use std::fs;
use std::path::Path;

use anyhow::{Context, Result};
use rusqlite::{Connection, OpenFlags, params};
use serde::{Deserialize, Serialize};
use vv_core::{
    AppConfig, ChordRecord, Justification, ScheduleItem, SongRecord, ThemePreset, book_meta,
    strip_markup_for_search,
};
use vv_db::{AppPaths, LibraryDb, load_config, save_config, save_schedule, save_themes};

fn file_mtime_secs(p: &Path) -> u64 {
    fs::metadata(p)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[derive(Debug, Default)]
struct SyncTimestamps {
    bibles_mtime: u64,
    songs_mtime: u64,
    chords_mtime: u64,
    themes_mtime: u64,
    schedule_mtime: u64,
}

fn copy_dir_missing_or_newer(src: &Path, dst: &Path, exts: Option<&[&str]>) -> Result<usize> {
    if !src.exists() {
        return Ok(0);
    }
    fs::create_dir_all(dst)?;
    let mut copied = 0usize;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if let Some(allowed) = exts {
            let ok = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| allowed.iter().any(|a| e.eq_ignore_ascii_case(a)))
                .unwrap_or(false);
            if !ok {
                continue;
            }
        }
        if let Some(name) = path.file_name() {
            let target = dst.join(name);
            let need_copy = !target.exists() || file_mtime_secs(&path) > file_mtime_secs(&target);
            if need_copy {
                fs::copy(&path, &target)?;
                copied += 1;
            }
        }
    }
    Ok(copied)
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub struct ImportReport {
    pub bible_versions: usize,
    pub bible_verses: usize,
    pub cross_refs: usize,
    pub songs: usize,
    pub chords: usize,
    pub themes: usize,
    pub schedule_items: usize,
    pub backgrounds_copied: usize,
    pub chord_diagrams_copied: usize,
    pub fonts_copied: usize,
}

#[derive(Debug, Deserialize)]
struct LegacyVersionFile {
    version: Vec<LegacyBibleVersionEntry>,
}

#[derive(Debug, Deserialize)]
struct LegacyBibleVersionEntry {
    name: String,
    file: String,
    #[serde(default = "default_font")]
    selectedfont: String,
    #[serde(default)]
    booknames: Vec<String>,
    #[serde(default)]
    copyright: String,
    #[serde(default = "default_true")]
    left2right: bool,
}

fn default_font() -> String {
    "Baloo Thambi".to_string()
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Deserialize)]
struct LegacyThemeFile {
    presentationthemes: Vec<LegacyThemeEntry>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(non_snake_case)]
struct LegacyThemeEntry {
    themeName: String,
    #[serde(default)]
    themeDescription: String,
    #[serde(default = "d80")]
    content1Left: i32,
    #[serde(default = "d130")]
    content1Top: i32,
    #[serde(default = "d1835")]
    content1Right: i32,
    #[serde(default = "d550")]
    content1Bottom: i32,
    #[serde(default = "d80")]
    content2Left: i32,
    #[serde(default = "d550")]
    content2Top: i32,
    #[serde(default = "d1835")]
    content2Right: i32,
    #[serde(default = "d970")]
    content2Bottom: i32,
    #[serde(default)]
    ShowPrimaryLang: bool,
    #[serde(default)]
    EnableUppercase: bool,
    #[serde(default)]
    EnableBorder: bool,
    #[serde(default)]
    EnableBlackBox: bool,
    #[serde(default)]
    SwapTranslations: bool,
    #[serde(default)]
    EnableLineWrap: bool,
    #[serde(default = "default_true")]
    EnableShadow: bool,
    #[serde(default = "default_true")]
    EnableHeaderBox: bool,
    #[serde(default = "default_true")]
    EnableOutline: bool,
    #[serde(default)]
    themeMaxFontSize: Option<serde_json::Value>,
    #[serde(default)]
    LineHeight: String,
    #[serde(default)]
    justification: Option<serde_json::Value>,
}

fn d80() -> i32 { 80 }
fn d130() -> i32 { 130 }
fn d550() -> i32 { 550 }
fn d970() -> i32 { 970 }
fn d1835() -> i32 { 1835 }

#[derive(Debug, Deserialize)]
struct LegacyScheduleItem {
    contenttype: i32,
    #[serde(default)]
    id: i64,
    #[serde(default)]
    songname: String,
    #[serde(default)]
    bookval: Option<serde_json::Value>,
    #[serde(default)]
    chapterval: Option<serde_json::Value>,
    #[serde(default)]
    verseval: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
struct LegacyCrossRefChapter {
    #[serde(default)]
    v: Vec<LegacyCrossRefVerse>,
}

#[derive(Debug, Deserialize)]
struct LegacyCrossRefVerse {
    #[serde(default)]
    r: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct LegacyConfigFile {
    #[serde(default)]
    configuration: Vec<serde_json::Value>,
}

fn clean_sentinel(val: Option<String>) -> String {
    match val {
        None => String::new(),
        Some(s) => {
            let t = s.trim();
            if t.eq_ignore_ascii_case("null") || t.eq_ignore_ascii_case("undefined") {
                String::new()
            } else {
                s
            }
        }
    }
}

fn flex_i64(r: &rusqlite::Row<'_>, idx: usize, default: i64) -> i64 {
    match r.get::<_, Option<rusqlite::types::Value>>(idx) {
        Ok(Some(rusqlite::types::Value::Integer(i))) => i,
        Ok(Some(rusqlite::types::Value::Real(f))) => f as i64,
        Ok(Some(rusqlite::types::Value::Text(s))) => {
            let t = s.trim();
            if t.eq_ignore_ascii_case("true") {
                1
            } else if t.eq_ignore_ascii_case("false") {
                0
            } else {
                t.parse::<f64>().map(|v| v as i64).unwrap_or(default)
            }
        }
        _ => default,
    }
}

fn parse_u16_json(v: &Option<serde_json::Value>, default: u16) -> u16 {
    match v {
        Some(serde_json::Value::Number(n)) => n.as_u64().unwrap_or(default as u64) as u16,
        Some(serde_json::Value::String(s)) => s.trim().parse().unwrap_or(default),
        _ => default,
    }
}

/// Imports Bibles, songs, chords, themes, schedule, backgrounds, and fonts from a user-selected directory
/// into GloryCast's own standalone storage.
pub fn import_library_folder(
    db: &LibraryDb,
    paths: &AppPaths,
    src_dir: &Path,
    fonts_dir: Option<&Path>,
) -> Result<ImportReport> {
    import_folder_inner(db, paths, src_dir, fonts_dir)
}

fn import_folder_inner(
    db: &LibraryDb,
    paths: &AppPaths,
    vvdata_dir: &Path,
    app_fonts_dir: Option<&Path>,
) -> Result<ImportReport> {
    paths.ensure_dirs()?;
    let force_all = true;
    let mut report = ImportReport::default();
    let mut prev_ts = SyncTimestamps::default();
    let (bibles_cnt, _, songs_cnt, _) = db.stats()?;

    // 1. Bibles
    let version_json_path = vvdata_dir.join("bible/version.json");
    let cur_bibles_mtime = file_mtime_secs(&version_json_path);
    if version_json_path.exists() && (force_all || bibles_cnt == 0 || cur_bibles_mtime > prev_ts.bibles_mtime) {
        prev_ts.bibles_mtime = cur_bibles_mtime;
        let txt = fs::read_to_string(&version_json_path)?;
        let parsed: LegacyVersionFile = serde_json::from_str(&txt)
            .with_context(|| format!("failed parsing {}", version_json_path.display()))?;
        for entry in parsed.version {
            let db_file = vvdata_dir.join("bible").join(&entry.file);
            if !db_file.exists() {
                continue;
            }
            let vid = db.upsert_bible_version(
                &entry.name,
                &entry.file,
                &entry.selectedfont,
                &entry.copyright,
                entry.left2right,
                &entry.booknames,
            )?;
            let src = Connection::open_with_flags(&db_file, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
            let count = db.with_conn(|dst| {
                let tx = dst.transaction()?;
                tx.execute("DELETE FROM bible_verses WHERE version_id = ?1", params![vid])?;
                let mut src_stmt =
                    src.prepare("SELECT bookNum, chNum, verseNum, word FROM words ORDER BY wordId ASC")?;
                let mut rows = src_stmt.query([])?;
                let mut ins = tx.prepare(
                    "INSERT OR REPLACE INTO bible_verses (version_id, book, chapter, verse, word)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                )?;
                let mut n = 0usize;
                while let Some(r) = rows.next()? {
                    let b: i64 = r.get(0)?;
                    let c: i64 = r.get(1)?;
                    let v: i64 = r.get(2)?;
                    let w: String = r.get::<_, Option<String>>(3)?.unwrap_or_default();
                    ins.execute(params![vid, b, c, v, w])?;
                    n += 1;
                }
                drop(ins);
                tx.commit()?;
                Ok(n)
            })?;
            report.bible_versions += 1;
            report.bible_verses += count;
        }

        // 2. Cross references (coupled with Bibles)
        let cr_dir = vvdata_dir.join("bible/cross-references");
        if cr_dir.exists() {
            let cr_count = db.with_conn(|dst| {
                let tx = dst.transaction()?;
                tx.execute("DELETE FROM cross_references", [])?;
                let mut ins = tx.prepare(
                    "INSERT INTO cross_references
                     (from_book, from_chapter, from_verse, to_book, to_start_ch, to_start_v, to_end_ch, to_end_v, weight)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                )?;
                let mut total = 0usize;
                for book_num in 1u8..=66 {
                    let fp = cr_dir.join(format!("cross_reference_{book_num}.json"));
                    if !fp.exists() {
                        continue;
                    }
                    let raw = fs::read_to_string(&fp)?;
                    let chapters: Vec<LegacyCrossRefChapter> = match serde_json::from_str(&raw) {
                        Ok(v) => v,
                        Err(_) => continue,
                    };
                    for (ch_idx, ch) in chapters.iter().enumerate() {
                        let from_ch = (ch_idx + 1) as i64;
                        for (v_idx, v) in ch.v.iter().enumerate() {
                            let from_v = (v_idx + 1) as i64;
                            for rstr in &v.r {
                                let nums: Vec<i64> = rstr
                                    .split_whitespace()
                                    .filter_map(|x| x.parse::<i64>().ok())
                                    .collect();
                                match nums.as_slice() {
                                    [tb, tc, tv, w] => {
                                        ins.execute(params![book_num as i64, from_ch, from_v, tb, tc, tv, tc, tv, w])?;
                                        total += 1;
                                    }
                                    [tb, tc, tv, tec, tev, w] => {
                                        ins.execute(params![book_num as i64, from_ch, from_v, tb, tc, tv, tec, tev, w])?;
                                        total += 1;
                                    }
                                    _ => {}
                                }
                            }
                        }
                    }
                }
                drop(ins);
                tx.commit()?;
                Ok(total)
            })?;
            report.cross_refs = cr_count;
        }
    }

    // 3. Songs
    let songs_db = vvdata_dir.join("songs/songs.db");
    let cur_songs_mtime = file_mtime_secs(&songs_db);
    if songs_db.exists() && (force_all || songs_cnt == 0 || cur_songs_mtime > prev_ts.songs_mtime) {
        prev_ts.songs_mtime = cur_songs_mtime;
        let src = Connection::open_with_flags(&songs_db, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        let count = db.with_conn(|dst| {
            let tx = dst.transaction()?;
            tx.execute("DELETE FROM songs", [])?;
            let mut src_stmt = src.prepare(
                "SELECT id, name, title2, cat, subcat, font, font2, lyrics, lyrics2,
                        slideseq, key, tags, copy, notes, yvideo, bkgndfname, timestamp,
                        rating, chordsavailable, usagecount
                 FROM sm ORDER BY id ASC",
            )?;
            let mut rows = src_stmt.query([])?;
            let mut ins = tx.prepare(
                "INSERT INTO songs (
                    id, name, title2, cat, subcat, font, font2, lyrics, lyrics2,
                    lyrics_plain, lyrics2_plain, slideseq, key, tags, copy, notes,
                    yvideo, bkgndfname, timestamp, rating, chordsavailable, usagecount
                 ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22)",
            )?;
            let mut n = 0usize;
            while let Some(r) = rows.next()? {
                let id: i64 = r.get(0)?;
                let name = clean_sentinel(r.get(1)?);
                let title2 = clean_sentinel(r.get(2)?);
                let cat = clean_sentinel(r.get(3)?);
                let subcat = clean_sentinel(r.get(4)?);
                let font = clean_sentinel(r.get(5)?);
                let font2 = clean_sentinel(r.get(6)?);
                let lyrics = clean_sentinel(r.get(7)?);
                let lyrics2 = clean_sentinel(r.get(8)?);
                let lp1 = strip_markup_for_search(&lyrics);
                let lp2 = strip_markup_for_search(&lyrics2);
                let slideseq = clean_sentinel(r.get(9)?);
                let key = clean_sentinel(r.get(10)?);
                let tags = clean_sentinel(r.get(11)?);
                let copy = clean_sentinel(r.get(12)?);
                let notes = clean_sentinel(r.get(13)?);
                let yvideo = clean_sentinel(r.get(14)?);
                let bkgnd = clean_sentinel(r.get(15)?);
                let ts = clean_sentinel(r.get(16)?);
                let rating = flex_i64(r, 17, 0);
                let chords_avail = flex_i64(r, 18, 0);
                let usage = flex_i64(r, 19, 0);

                ins.execute(params![
                    id, name, title2, cat, subcat,
                    if font.is_empty() { "Baloo Thambi".to_string() } else { font },
                    if font2.is_empty() { "Cabin".to_string() } else { font2 },
                    lyrics, lyrics2, lp1, lp2, slideseq, key, tags, copy, notes,
                    yvideo, bkgnd, ts, rating, chords_avail, usage
                ])?;
                n += 1;
            }
            drop(ins);
            tx.commit()?;
            Ok(n)
        })?;
        report.songs = count;
    }

    // 4. Chords
    let chords_db = vvdata_dir.join("songs/chords.db");
    let cur_chords_mtime = file_mtime_secs(&chords_db);
    if chords_db.exists() && (force_all || cur_chords_mtime > prev_ts.chords_mtime) {
        prev_ts.chords_mtime = cur_chords_mtime;
        let src = Connection::open_with_flags(&chords_db, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        let count = db.with_conn(|dst| {
            let tx = dst.transaction()?;
            tx.execute("DELETE FROM chords", [])?;
            let mut src_stmt = src.prepare(
                "SELECT id, title, lyrics, chords, key, chordsby, timestamp, bpm, notes,
                        timesignature, rhythm, complexity, tags, rating, original, usagecount,
                        category, additional, songnum
                 FROM cm ORDER BY id ASC",
            )?;
            let mut rows = src_stmt.query([])?;
            let mut ins = tx.prepare(
                "INSERT INTO chords (
                    id, title, lyrics, chords, key, chordsby, timestamp, bpm, notes,
                    timesignature, rhythm, complexity, tags, rating, original, usagecount,
                    category, additional, songnum
                 ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19)",
            )?;
            let mut n = 0usize;
            while let Some(r) = rows.next()? {
                let id: i64 = r.get(0)?;
                let title = clean_sentinel(r.get(1)?);
                let lyrics = clean_sentinel(r.get(2)?);
                let chords = clean_sentinel(r.get(3)?);
                let key = clean_sentinel(r.get(4)?);
                let chordsby = clean_sentinel(r.get(5)?);
                let ts = clean_sentinel(r.get(6)?);
                let bpm = flex_i64(r, 7, 0);
                let notes = clean_sentinel(r.get(8)?);
                let timesig = clean_sentinel(r.get(9)?);
                let rhythm = clean_sentinel(r.get(10)?);
                let comp = clean_sentinel(r.get(11)?);
                let tags = clean_sentinel(r.get(12)?);
                let rating = flex_i64(r, 13, 0);
                let orig = flex_i64(r, 14, 1);
                let usage = flex_i64(r, 15, 0);
                let cat = clean_sentinel(r.get(16)?);
                let add = clean_sentinel(r.get(17)?);
                let songnum = clean_sentinel(r.get(18)?);
                ins.execute(params![
                    id, title, lyrics, chords, key, chordsby, ts, bpm, notes,
                    timesig, rhythm, comp, tags, rating, orig, usage, cat, add, songnum
                ])?;
                n += 1;
            }
            drop(ins);
            tx.commit()?;
            Ok(n)
        })?;
        report.chords = count;
    }

    // 5. Themes
    let theme_path = vvdata_dir.join("theme/theme.json");
    let cur_themes_mtime = file_mtime_secs(&theme_path);
    if theme_path.exists() && (force_all || cur_themes_mtime > prev_ts.themes_mtime) {
        prev_ts.themes_mtime = cur_themes_mtime;
        let raw = fs::read_to_string(&theme_path)?;
        if let Ok(parsed) = serde_json::from_str::<LegacyThemeFile>(&raw) {
            let themes: Vec<ThemePreset> = parsed
                .presentationthemes
                .into_iter()
                .map(|t| {
                    let max_font_size = match t.themeMaxFontSize {
                        Some(serde_json::Value::Number(n)) => n.as_u64().unwrap_or(80) as u16,
                        Some(serde_json::Value::String(s)) => s.trim().parse().unwrap_or(80),
                        _ => 80,
                    };
                    let justification = match t.justification {
                        Some(serde_json::Value::String(s)) if s == "0" => Justification::Left,
                        Some(serde_json::Value::String(s)) if s == "2" => Justification::Right,
                        Some(serde_json::Value::Number(n)) if n.as_u64() == Some(0) => Justification::Left,
                        Some(serde_json::Value::Number(n)) if n.as_u64() == Some(2) => Justification::Right,
                        _ => Justification::Center,
                    };
                    ThemePreset {
                        theme_name: t.themeName,
                        theme_description: t.themeDescription,
                        content1_left: t.content1Left,
                        content1_top: t.content1Top,
                        content1_right: t.content1Right,
                        content1_bottom: t.content1Bottom,
                        content2_left: t.content2Left,
                        content2_top: t.content2Top,
                        content2_right: t.content2Right,
                        content2_bottom: t.content2Bottom,
                        show_primary_lang: t.ShowPrimaryLang,
                        enable_uppercase: t.EnableUppercase,
                        enable_border: t.EnableBorder,
                        enable_black_box: t.EnableBlackBox,
                        swap_translations: t.SwapTranslations,
                        enable_line_wrap: t.EnableLineWrap,
                        enable_shadow: t.EnableShadow,
                        enable_header_box: t.EnableHeaderBox,
                        enable_outline: t.EnableOutline,
                        max_font_size,
                        line_height: t.LineHeight,
                        justification,
                        ..ThemePreset::default()
                    }
                })
                .collect();
            if !themes.is_empty() {
                report.themes = themes.len();
                save_themes(paths, &themes)?;
            }
        }
    }

    // 6. Schedule
    let schedule_path = vvdata_dir.join("schedule/schedule.json");
    let cur_sch_mtime = file_mtime_secs(&schedule_path);
    if schedule_path.exists() && (force_all || cur_sch_mtime > prev_ts.schedule_mtime) {
        prev_ts.schedule_mtime = cur_sch_mtime;
        let raw = fs::read_to_string(&schedule_path)?;
        if let Ok(items) = serde_json::from_str::<Vec<LegacyScheduleItem>>(&raw) {
            let mut out = Vec::new();
            for (idx, it) in items.into_iter().enumerate() {
                if it.contenttype == 1 {
                    let b = parse_u16_json(&it.bookval, 1) as u8;
                    let c = parse_u16_json(&it.chapterval, 1);
                    let v = parse_u16_json(&it.verseval, 1);
                    let bname = book_meta(b).map(|m| m.english).unwrap_or("Book");
                    out.push(ScheduleItem::Verse {
                        id: format!("imp-v-{idx}"),
                        book: b,
                        chapter: c,
                        verse: v,
                        label: format!("{bname} {c}:{v}"),
                    });
                } else {
                    out.push(ScheduleItem::Song {
                        id: format!("imp-s-{idx}"),
                        song_id: it.id,
                        title: it.songname,
                    });
                }
            }
            report.schedule_items = out.len();
            save_schedule(paths, &out)?;
        }
    }

    // 7. Config preferences mapping (initial import only so user UI config tweaks aren't clobbered)
    let cfg_path = vvdata_dir.join("config/config.json");
    if cfg_path.exists() && force_all {
        let raw = fs::read_to_string(&cfg_path)?;
        if let Ok(legacy) = serde_json::from_str::<LegacyConfigFile>(&raw)
            && let Some(c0) = legacy.configuration.first()
        {
            let mut cfg = load_config(paths).unwrap_or_else(|_| AppConfig::default());
            if let Some(v1) = c0.get("version1").and_then(|v| v.as_str()).and_then(|s| s.parse::<usize>().ok())
                && let Ok(versions) = db.list_bible_versions()
                && let Some(found) = versions.get(v1)
            {
                cfg.version1_id = found.id;
            }
            if let Some(v2) = c0.get("version2").and_then(|v| v.as_str()).and_then(|s| s.parse::<usize>().ok())
                && let Ok(versions) = db.list_bible_versions()
                && let Some(found) = versions.get(v2)
            {
                cfg.version2_id = Some(found.id);
            }
            if let Some(b) = c0.get("SelectedBackgroundFilename").and_then(|v| v.as_str()) {
                let b_clean = b.trim();
                if !b_clean.is_empty() {
                    cfg.background_asset = Some(b_clean.to_string());
                    let lower = b_clean.to_ascii_lowercase();
                    cfg.is_video_background =
                        lower.ends_with(".mp4") || lower.ends_with(".webm") || lower.ends_with(".mov");
                }
            }
            if let Some(t1) = c0.get("Text1Color").and_then(|v| v.as_str()) {
                cfg.text1_color = t1.to_string();
            }
            if let Some(t2) = c0.get("Text2Color").and_then(|v| v.as_str()) {
                cfg.text2_color = t2.to_string();
            }
            if let Some(lc) = c0.get("LayerColor").and_then(|v| v.as_str()) {
                cfg.layer_color = lc.to_string();
            }
            if let Some(sb) = c0.get("ShadedBackground").and_then(|v| v.as_bool()) {
                cfg.shaded_background = sb;
            }
            if let Some(dm) = c0.get("DarkMode").and_then(|v| v.as_bool()) {
                cfg.dark_mode = dm;
            }
            if let Some(et) = c0.get("EnableTransition").and_then(|v| v.as_bool()) {
                cfg.enable_transition = et;
            }
            save_config(paths, &cfg)?;
        }
    }

    // 8. Media & Chord Diagrams (incremental newer/missing file copy)
    let bg_src = vvdata_dir.join("background/still");
    report.backgrounds_copied += copy_dir_missing_or_newer(&bg_src, &paths.backgrounds_dir, None)?;
    let motion_src = vvdata_dir.join("background/motion");
    report.backgrounds_copied += copy_dir_missing_or_newer(&motion_src, &paths.backgrounds_dir, None)?;
    for sub in ["guitar", "piano"] {
        let src_sub = bg_src.join("chords").join(sub);
        report.chord_diagrams_copied +=
            copy_dir_missing_or_newer(&src_sub, &paths.chord_diagrams_dir.join(sub), None)?;
    }

    // 9. Fonts
    if let Some(font_dir) = app_fonts_dir {
        report.fonts_copied +=
            copy_dir_missing_or_newer(font_dir, &paths.fonts_dir, Some(&["ttf", "otf", "woff", "woff2"]))?;
    } else if vvdata_dir.join("fonts").exists() {
        report.fonts_copied +=
            copy_dir_missing_or_newer(&vvdata_dir.join("fonts"), &paths.fonts_dir, Some(&["ttf", "otf", "woff", "woff2"]))?;
    }

    let _ = prev_ts;
    Ok(report)
}

pub fn export_songs_xml(songs: &[SongRecord]) -> String {
    let mut xml = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<songDB>\n<type>XMLsong</type>\n");
    for s in songs {
        xml.push_str("<song>\n");
        xml.push_str(&format!("  <category>{}</category>\n", escape_xml(&s.category)));
        xml.push_str(&format!("  <name>{}</name>\n", escape_xml(&s.name)));
        xml.push_str(&format!("  <font>{}</font>\n", escape_xml(&s.font)));
        xml.push_str(&format!("  <font2>{}</font2>\n", escape_xml(&s.font2)));
        xml.push_str(&format!("  <timestamp>{}</timestamp>\n", escape_xml(&s.timestamp)));
        xml.push_str(&format!("  <yvideo>{}</yvideo>\n", escape_xml(&s.yvideo)));
        xml.push_str(&format!("  <bkgnd>{}</bkgnd>\n", escape_xml(&s.bkgndfname)));
        xml.push_str(&format!("  <key>{}</key>\n", escape_xml(&s.key)));
        xml.push_str(&format!("  <copyright>{}</copyright>\n", escape_xml(&s.copy)));
        xml.push_str(&format!("  <notes>{}</notes>\n", escape_xml(&s.notes)));
        xml.push_str(&format!("  <slide><![CDATA[{}]]></slide>\n", s.lyrics.replace("]]>", "]]]]><![CDATA[>")));
        xml.push_str(&format!("  <slide2><![CDATA[{}]]></slide2>\n", s.lyrics2.replace("]]>", "]]]]><![CDATA[>")));
        xml.push_str(&format!("  <name2><![CDATA[{}]]></name2>\n", s.title2.replace("]]>", "]]]]><![CDATA[>")));
        xml.push_str(&format!("  <tags><![CDATA[{}]]></tags>\n", s.tags.replace("]]>", "]]]]><![CDATA[>")));
        xml.push_str(&format!("  <slideseq><![CDATA[{}]]></slideseq>\n", s.slideseq.replace("]]>", "]]]]><![CDATA[>")));
        xml.push_str(&format!("  <subcat><![CDATA[{}]]></subcat>\n", s.subcat.replace("]]>", "]]]]><![CDATA[>")));
        xml.push_str("</song>\n");
    }
    xml.push_str("</songDB>\n");
    xml
}

pub fn import_songs_xml(xml: &str) -> Result<Vec<SongRecord>> {
    let doc = roxmltree::Document::parse(xml)?;
    let root = doc.root_element();
    let mut out = Vec::new();
    for node in root.children().filter(|n| n.has_tag_name("song")) {
        let child_text = |tag: &str| -> String {
            node.children()
                .find(|n| n.has_tag_name(tag))
                .and_then(|n| n.text())
                .unwrap_or("")
                .to_string()
        };
        let name = child_text("name");
        if name.trim().is_empty() {
            continue;
        }
        out.push(SongRecord {
            id: 0,
            name,
            title2: child_text("name2"),
            category: {
                let c = child_text("category");
                if c.is_empty() { "My Songs".to_string() } else { c }
            },
            subcat: child_text("subcat"),
            font: {
                let f = child_text("font");
                if f.is_empty() { "Baloo Thambi".to_string() } else { f }
            },
            font2: {
                let f = child_text("font2");
                if f.is_empty() { "Cabin".to_string() } else { f }
            },
            lyrics: child_text("slide"),
            lyrics2: child_text("slide2"),
            slideseq: child_text("slideseq"),
            key: child_text("key"),
            tags: child_text("tags"),
            copy: child_text("copyright"),
            notes: child_text("notes"),
            yvideo: child_text("yvideo"),
            bkgndfname: child_text("bkgnd"),
            timestamp: child_text("timestamp"),
            rating: 0,
            chordsavailable: false,
            usagecount: 0,
        });
    }
    Ok(out)
}

#[derive(Debug, Serialize, Deserialize)]
struct ChordsExchangeEnvelope {
    #[serde(rename = "type")]
    kind: String,
    version: String,
    exported: String,
    count: usize,
    chords: Vec<ChordRecord>,
}

pub fn export_chords_json(chords: &[ChordRecord]) -> Result<String> {
    let env = ChordsExchangeEnvelope {
        kind: "GloryCastChords".to_string(),
        version: "1.0".to_string(),
        exported: "".to_string(),
        count: chords.len(),
        chords: chords.to_vec(),
    };
    Ok(serde_json::to_string_pretty(&env)?)
}

pub fn import_chords_json(raw: &str) -> Result<Vec<ChordRecord>> {
    let env: ChordsExchangeEnvelope = serde_json::from_str(raw)?;
    if env.kind != "GloryCastChords" {
        anyhow::bail!("Not a valid GloryCast Chords export");
    }
    Ok(env.chords)
}

fn escape_xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn xml_roundtrip_escapes_cleanly() {
        let s = SongRecord {
            id: 1,
            name: "Grace & Peace".to_string(),
            title2: "Sub".to_string(),
            category: "My Songs".to_string(),
            subcat: "10".to_string(),
            font: "Baloo Thambi".to_string(),
            font2: "Cabin".to_string(),
            lyrics: "Line 1<BR>Line 2<slide>".to_string(),
            lyrics2: "".to_string(),
            slideseq: "".to_string(),
            key: "C".to_string(),
            tags: "worship".to_string(),
            copy: "A & B".to_string(),
            notes: "Note".to_string(),
            yvideo: "".to_string(),
            bkgndfname: "".to_string(),
            timestamp: "".to_string(),
            rating: 0,
            chordsavailable: false,
            usagecount: 0,
        };
        let xml = export_songs_xml(&[s]);
        let parsed = import_songs_xml(&xml).unwrap();
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].name, "Grace & Peace");
        assert_eq!(parsed[0].lyrics, "Line 1<BR>Line 2<slide>");
        assert_eq!(parsed[0].copy, "A & B");
    }
}
