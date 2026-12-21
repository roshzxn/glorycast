use std::fs;
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{Context, Result};
use once_cell::sync::Lazy;
use regex::Regex;
use rusqlite::{Connection, OpenFlags, params};
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use vv_core::BOOKS;
use vv_db::LibraryDb;
use zip::ZipArchive;

const VERSEVIEW_PAGE_URL: &str = "https://verseview.com/bible-database";
const VERSEVIEW_DB_BASE: &str = "https://www.verseview.com/downloads/bibledb/";
const MAX_BIBLE_BYTES: usize = 80 * 1024 * 1024;

static SCRIPT_SRC_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r#"src=["']([^"']*index[^"']*\.js)["']"#).unwrap());
static LANG_BLOCK_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r#"language\s*:\s*"([^"]+)"\s*,\s*bibles\s*:\s*\[([^\]]*)\]"#).unwrap()
});
static BIBLE_ENTRY_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r#"name\s*:\s*"([^"]+)"\s*,\s*url\s*:\s*(?:`\$\{[a-zA-Z0-9_]+\}|")([^"`]+)[`"]"#)
        .unwrap()
});

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OnlineBibleCatalogItem {
    pub id: String,
    pub language: String,
    pub name: String,
    pub url: String,
    pub format: String,
    pub license_note: String,
    pub recommended_font: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OnlineBibleCatalogResponse {
    pub source: String,
    pub source_url: String,
    pub items: Vec<OnlineBibleCatalogItem>,
}

struct TempFileGuard(PathBuf);

impl Drop for TempFileGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

fn recommend_font_for_language(language: &str, name: &str) -> String {
    let low = format!("{} {}", language, name).to_ascii_lowercase();
    if low.contains("tamil") {
        "Baloo Thambi".to_string()
    } else if low.contains("malayalam") {
        "Baloo Chettan".to_string()
    } else if low.contains("kannada") {
        "Baloo Tamma 2".to_string()
    } else if low.contains("telugu") {
        "Baloo Tammudu".to_string()
    } else if low.contains("hindi") || low.contains("marathi") {
        "Noto Sans Devanagari".to_string()
    } else if low.contains("bengali") {
        "Noto Sans Bengali".to_string()
    } else if low.contains("arabic") || low.contains("urdu") {
        "Noto Sans Arabic".to_string()
    } else {
        "Cabin".to_string()
    }
}

fn infer_license_note(name: &str, url: &str) -> String {
    let low = format!("{} {}", name, url).to_ascii_lowercase();
    if low.contains("kjv.db")
        || low.contains("king james")
        || low.contains("american standard")
        || low.contains("german luther")
        || low.contains("elberfelder")
        || low.contains("louis segond")
        || low.contains("synodal")
        || low.contains("smith van dyke")
        || low.contains("finnish_1938")
        || low.contains("greek.db")
        || low.contains("raw.githubusercontent.com/sajeevavahini")
    {
        "Open / Public Domain".to_string()
    } else {
        "VerseVIEW Catalog (Check local church license)".to_string()
    }
}

fn infer_format(url: &str) -> String {
    let low = url.to_ascii_lowercase();
    if low.ends_with(".zip") {
        "zip_db".to_string()
    } else if low.ends_with(".xml") {
        "zefania_xml".to_string()
    } else {
        "sqlite_db".to_string()
    }
}

fn make_catalog_item(language: &str, name: &str, url: &str) -> OnlineBibleCatalogItem {
    let clean_url = url.trim().replace(' ', "%20");
    let slug = clean_url
        .rsplit('/')
        .next()
        .unwrap_or(name)
        .to_ascii_lowercase()
        .replace(|c: char| !c.is_ascii_alphanumeric(), "_");
    OnlineBibleCatalogItem {
        id: format!(
            "{}_{}",
            language
                .to_ascii_lowercase()
                .replace(|c: char| !c.is_ascii_alphanumeric(), "_"),
            slug
        ),
        language: language.trim().to_string(),
        name: name.trim().to_string(),
        format: infer_format(&clean_url),
        license_note: infer_license_note(name, &clean_url),
        recommended_font: recommend_font_for_language(language, name),
        url: clean_url,
    }
}

/// Parses the public `verseview.com/bible-database` frontend JS bundle catalog dynamically.
pub fn parse_verseview_catalog_js(bundle_js: &str) -> Vec<OnlineBibleCatalogItem> {
    let mut out = Vec::new();
    for lang_cap in LANG_BLOCK_RE.captures_iter(bundle_js) {
        let language = lang_cap.get(1).map(|m| m.as_str()).unwrap_or("Other");
        let list_raw = lang_cap.get(2).map(|m| m.as_str()).unwrap_or("");
        for entry_cap in BIBLE_ENTRY_RE.captures_iter(list_raw) {
            let name = entry_cap.get(1).map(|m| m.as_str()).unwrap_or("");
            let rel_or_url = entry_cap.get(2).map(|m| m.as_str()).unwrap_or("");
            if name.is_empty() || rel_or_url.is_empty() {
                continue;
            }
            let full_url = if rel_or_url.starts_with("http://") || rel_or_url.starts_with("https://")
            {
                rel_or_url.to_string()
            } else {
                format!("{VERSEVIEW_DB_BASE}{}", rel_or_url.trim_start_matches('/'))
            };
            out.push(make_catalog_item(language, name, &full_url));
        }
    }
    out
}

pub fn curated_fallback_catalog() -> Vec<OnlineBibleCatalogItem> {
    let entries: &[(&str, &str, &str)] = &[
        ("English", "King James Version (Open XML)", "https://raw.githubusercontent.com/sajeevavahini/bibles/main/King%20James%20Version%20(1769).xml"),
        ("English", "American Standard Version (Open XML)", "https://raw.githubusercontent.com/sajeevavahini/bibles/main/American%20Standard%20Version%20(1901).xml"),
        ("English", "King James Version (SQLite)", "https://www.verseview.com/downloads/bibledb/kjv.db"),
        ("English", "Updated King James Version", "https://www.verseview.com/downloads/bibledb/english_ukjv.db"),
        ("English", "American King James Version", "https://www.verseview.com/downloads/bibledb/english_akjv.db"),
        ("Tamil", "Tamil BSI", "https://www.verseview.com/downloads/bibledb/tamil.db"),
        ("Malayalam", "Malayalam BSI Unicode", "https://www.verseview.com/downloads/bibledb/municode_12.db"),
        ("Hindi", "Hindi BSI", "https://www.verseview.com/downloads/bibledb/hindi_unicode.db"),
        ("Telugu", "Telugu BSI", "https://www.verseview.com/downloads/bibledb/telugu.db"),
        ("Kannada", "Kannada WBTC", "https://www.verseview.com/downloads/bibledb/kannada_wbtc.db"),
        ("Marathi", "Marathi Bible", "https://www.verseview.com/downloads/bibledb/Marathi_Bible.zip"),
        ("Bengali", "Bengali Bible", "https://www.verseview.com/downloads/bibledb/bengali.db"),
        ("Spanish", "La Biblia de las Americas", "https://www.verseview.com/downloads/bibledb/lbla.db"),
        ("Spanish", "Reina - Valera 1960", "https://www.verseview.com/downloads/bibledb/spanish_reina.db"),
        ("French", "French Louis Segond", "https://www.verseview.com/downloads/bibledb/lsg_french.db"),
        ("German", "German Luther", "https://www.verseview.com/downloads/bibledb/german_luther.db"),
        ("Arabic", "Arabic Smith Van Dyke", "https://www.verseview.com/downloads/bibledb/arabic.db"),
        ("Greek", "Greek Bible", "https://www.verseview.com/downloads/bibledb/greek.db"),
        ("Russian", "Russian Synodal", "https://www.verseview.com/downloads/bibledb/rus_synodal.db"),
    ];
    entries
        .iter()
        .map(|(lang, name, url)| make_catalog_item(lang, name, url))
        .collect()
}

/// Fetches live Bible database catalog from `https://verseview.com/bible-database`,
/// appending open XML Bible mirrors and falling back gracefully if offline.
pub async fn fetch_verseview_bible_catalog() -> OnlineBibleCatalogResponse {
    let open_xml_extras = [
        make_catalog_item(
            "English",
            "King James Version (Open Zefania XML)",
            "https://raw.githubusercontent.com/sajeevavahini/bibles/main/King%20James%20Version%20(1769).xml",
        ),
        make_catalog_item(
            "English",
            "American Standard Version (Open Zefania XML)",
            "https://raw.githubusercontent.com/sajeevavahini/bibles/main/American%20Standard%20Version%20(1901).xml",
        ),
    ];

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .user_agent("GloryCast/0.2")
        .build();

    if let Ok(cli) = client
        && let Ok(html_resp) = cli.get(VERSEVIEW_PAGE_URL).send().await
        && html_resp.status().is_success()
        && let Ok(html) = html_resp.text().await
        && let Some(cap) = SCRIPT_SRC_RE.captures(&html)
    {
        let script_rel = cap.get(1).map(|m| m.as_str()).unwrap_or("");
        let script_url = if script_rel.starts_with("http") {
            script_rel.to_string()
        } else {
            format!("https://verseview.com/{}", script_rel.trim_start_matches('/'))
        };
        if let Ok(js_resp) = cli.get(&script_url).send().await
            && js_resp.status().is_success()
            && let Ok(js) = js_resp.text().await
        {
            let mut items = parse_verseview_catalog_js(&js);
            if !items.is_empty() {
                for extra in open_xml_extras {
                    if !items.iter().any(|x| x.url == extra.url) {
                        items.push(extra);
                    }
                }
                return OnlineBibleCatalogResponse {
                    source: "live".to_string(),
                    source_url: VERSEVIEW_PAGE_URL.to_string(),
                    items,
                };
            }
        }
    }

    OnlineBibleCatalogResponse {
        source: "cached".to_string(),
        source_url: VERSEVIEW_PAGE_URL.to_string(),
        items: curated_fallback_catalog(),
    }
}

/// Parses CSV-quoted 66-book names stored inside VerseVIEW SQLite `configuration.booknames`.
pub fn parse_csv_booknames(raw: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut in_quotes = false;
    for ch in raw.chars() {
        match ch {
            '"' => in_quotes = !in_quotes,
            ',' if !in_quotes => {
                let t = cur.trim().to_string();
                if !t.is_empty() {
                    out.push(t);
                }
                cur.clear();
            }
            other => cur.push(other),
        }
    }
    let tail = cur.trim().to_string();
    if !tail.is_empty() {
        out.push(tail);
    }
    if out.len() < 66 {
        for meta in BOOKS.iter().skip(out.len()) {
            out.push(meta.english.to_string());
        }
    }
    out
}

/// Copies all `(bookNum, chNum, verseNum, word)` rows from an already-opened VerseVIEW SQLite DB.
pub fn import_sqlite_db_verses(db: &LibraryDb, version_id: i64, db_path: &Path) -> Result<usize> {
    let src = Connection::open_with_flags(db_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .with_context(|| format!("failed opening source SQLite Bible {}", db_path.display()))?;
    db.with_conn(|dst| {
        let tx = dst.transaction()?;
        tx.execute("DELETE FROM bible_verses WHERE version_id = ?1", params![version_id])?;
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
            ins.execute(params![version_id, b, c, v, w])?;
            n += 1;
        }
        drop(ins);
        tx.commit()?;
        Ok(n)
    })
}

fn contains_rtl_script(samples: &[&str]) -> bool {
    samples
        .iter()
        .flat_map(|s| s.chars())
        .any(|c| matches!(c as u32, 0x0590..=0x06FF | 0x0750..=0x077F))
}

fn pick_best_font(raw_fonts_csv: &str, title: &str) -> String {
    let low = format!("{} {}", title, raw_fonts_csv).to_ascii_lowercase();
    if low.contains("tamil") {
        return "Baloo Thambi".to_string();
    }
    let first = raw_fonts_csv
        .split(',')
        .map(str::trim)
        .find(|s| !s.is_empty())
        .unwrap_or("Baloo Thambi");
    first.to_string()
}

/// Imports a standalone VerseVIEW SQLite `.db` Bible file by reading `configuration` + `words`.
pub fn import_verseview_db_file(
    db: &LibraryDb,
    db_path: &Path,
    name_hint: Option<&str>,
    slug_hint: Option<&str>,
) -> Result<(i64, usize, String)> {
    let src = Connection::open_with_flags(db_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .with_context(|| format!("failed opening Bible DB {}", db_path.display()))?;

    let (title, description, copyrights, fonts, booknames_raw) = src
        .query_row(
            "SELECT COALESCE(title, ''), COALESCE(description, ''), COALESCE(copyrights, ''),
                    COALESCE(fonts, ''), COALESCE(booknames, '')
             FROM configuration LIMIT 1",
            [],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                ))
            },
        )
        .unwrap_or_default();

    let stem = db_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Bible");
    let display_name = name_hint
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .or_else(|| {
            let desc = description.trim();
            let tit = title.trim();
            if !desc.is_empty() && !tit.is_empty() && desc.len() < 42 && !desc.eq_ignore_ascii_case(tit) {
                Some(format!("{desc} ({tit})"))
            } else if !desc.is_empty() && desc.len() < 56 {
                Some(desc.to_string())
            } else if !tit.is_empty() {
                Some(tit.to_string())
            } else {
                None
            }
        })
        .unwrap_or_else(|| stem.to_string());

    let file_slug = slug_hint
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| {
            db_path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("imported.db")
                .to_string()
        });

    let booknames = parse_csv_booknames(&booknames_raw);
    let selected_font = pick_best_font(&fonts, &display_name);
    let first_sample: String = src
        .query_row("SELECT COALESCE(word, '') FROM words LIMIT 1", [], |r| r.get(0))
        .unwrap_or_default();
    let ltr = !contains_rtl_script(&[&display_name, &first_sample]);

    let vid = db.upsert_bible_version(
        &display_name,
        &file_slug,
        &selected_font,
        copyrights.trim(),
        ltr,
        &booknames,
    )?;
    let count = import_sqlite_db_verses(db, vid, db_path)?;
    if count == 0 {
        anyhow::bail!("No Bible verses found in SQLite words table");
    }
    Ok((vid, count, display_name))
}

/// Imports open Zefania XML (`<XMLBIBLE>`) or Beblia XML (`<bible>`) into `LibraryDb`.
pub fn import_bible_xml(
    db: &LibraryDb,
    xml_text: &str,
    name_hint: Option<&str>,
    slug_hint: &str,
) -> Result<(i64, usize, String)> {
    let clean_xml = xml_text.trim_start_matches('\u{feff}').trim();
    let doc = roxmltree::Document::parse(clean_xml).context("Invalid XML Bible document")?;
    let root = doc.root_element();

    let mut title = name_hint
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_default();
    let mut copyright = String::new();

    if title.is_empty() {
        title = root
            .attribute("biblename")
            .or_else(|| root.attribute("translation"))
            .or_else(|| root.attribute("name"))
            .unwrap_or("")
            .trim()
            .to_string();
    }

    if let Some(info) = root.children().find(|n| n.has_tag_name("INFORMATION") || n.has_tag_name("information")) {
        let info_text = |tag: &str| -> String {
            info.children()
                .find(|c| c.tag_name().name().eq_ignore_ascii_case(tag))
                .and_then(|c| c.text())
                .unwrap_or("")
                .trim()
                .to_string()
        };
        if title.is_empty() {
            title = info_text("title");
        }
        copyright = info_text("rights");
    }
    if title.is_empty() {
        title = Path::new(slug_hint)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Imported XML Bible")
            .to_string();
    }

    let mut booknames: Vec<String> = BOOKS.iter().map(|b| b.english.to_string()).collect();
    let mut rows: Vec<(i64, i64, i64, String)> = Vec::new();

    let mut process_book = |book_node: roxmltree::Node<'_, '_>, fallback_num: i64| {
        let bnum = book_node
            .attribute("bnumber")
            .or_else(|| book_node.attribute("number"))
            .and_then(|s| s.trim().parse::<i64>().ok())
            .unwrap_or(fallback_num);
        if !(1..=66).contains(&bnum) {
            return;
        }
        if let Some(bname) = book_node
            .attribute("bname")
            .or_else(|| book_node.attribute("name"))
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            booknames[(bnum - 1) as usize] = bname.to_string();
        }
        let mut ch_idx = 0i64;
        for ch_node in book_node.children().filter(|n| {
            let t = n.tag_name().name();
            t.eq_ignore_ascii_case("CHAPTER") || t.eq_ignore_ascii_case("chapter")
        }) {
            ch_idx += 1;
            let cnum = ch_node
                .attribute("cnumber")
                .or_else(|| ch_node.attribute("number"))
                .and_then(|s| s.trim().parse::<i64>().ok())
                .unwrap_or(ch_idx);
            let mut v_idx = 0i64;
            for v_node in ch_node.children().filter(|n| {
                let t = n.tag_name().name();
                t.eq_ignore_ascii_case("VERS")
                    || t.eq_ignore_ascii_case("verse")
                    || t.eq_ignore_ascii_case("v")
            }) {
                v_idx += 1;
                let vnum = v_node
                    .attribute("vnumber")
                    .or_else(|| v_node.attribute("number"))
                    .and_then(|s| s.trim().parse::<i64>().ok())
                    .unwrap_or(v_idx);
                let text: String = v_node
                    .descendants()
                    .filter(|d| d.is_text())
                    .filter_map(|d| d.text())
                    .collect::<Vec<_>>()
                    .join(" ")
                    .split_whitespace()
                    .collect::<Vec<_>>()
                    .join(" ");
                if !text.is_empty() {
                    rows.push((bnum, cnum, vnum, text));
                }
            }
        }
    };

    let mut book_seq = 0i64;
    for child in root.children() {
        let tag = child.tag_name().name();
        if tag.eq_ignore_ascii_case("BIBLEBOOK") || tag.eq_ignore_ascii_case("book") {
            book_seq += 1;
            process_book(child, book_seq);
        } else if tag.eq_ignore_ascii_case("testament") {
            for b in child.children().filter(|n| {
                let t = n.tag_name().name();
                t.eq_ignore_ascii_case("BIBLEBOOK") || t.eq_ignore_ascii_case("book")
            }) {
                book_seq += 1;
                process_book(b, book_seq);
            }
        }
    }

    if rows.is_empty() {
        anyhow::bail!("No verses parsed from XML Bible (supported formats: Zefania XML & Beblia XML)");
    }

    let first_word = rows.first().map(|r| r.3.as_str()).unwrap_or("");
    let ltr = !contains_rtl_script(&[&title, first_word]);
    let font = recommend_font_for_language("", &title);

    let vid = db.upsert_bible_version(&title, slug_hint, &font, &copyright, ltr, &booknames)?;
    let count = db.with_conn(|dst| {
        let tx = dst.transaction()?;
        tx.execute("DELETE FROM bible_verses WHERE version_id = ?1", params![vid])?;
        let mut ins = tx.prepare(
            "INSERT OR REPLACE INTO bible_verses (version_id, book, chapter, verse, word)
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )?;
        for (b, c, v, w) in &rows {
            ins.execute(params![vid, b, c, v, w])?;
        }
        drop(ins);
        tx.commit()?;
        Ok(rows.len())
    })?;
    Ok((vid, count, title))
}

/// Imports a standalone `.db` SQLite, `.zip` archive, or `.xml` Bible from raw bytes.
pub fn import_bible_bytes(
    db: &LibraryDb,
    bytes: &[u8],
    filename_hint: &str,
    name_hint: Option<&str>,
) -> Result<(i64, usize, String)> {
    if bytes.len() > MAX_BIBLE_BYTES {
        anyhow::bail!("Bible file exceeds maximum supported size (80 MB)");
    }
    if bytes.starts_with(b"SQLite format 3\0") {
        let tmp_path = std::env::temp_dir().join(format!("gc-bible-{}.db", Uuid::new_v4()));
        fs::write(&tmp_path, bytes)?;
        let _guard = TempFileGuard(tmp_path.clone());
        let slug = Path::new(filename_hint)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("imported.db");
        return import_verseview_db_file(db, &tmp_path, name_hint, Some(slug));
    }

    if bytes.starts_with(b"PK\x03\x04") {
        let mut archive = ZipArchive::new(Cursor::new(bytes)).context("Invalid ZIP archive")?;
        for i in 0..archive.len() {
            let mut file = archive.by_index(i)?;
            if file.is_dir() {
                continue;
            }
            let inner_name = file.name().to_string();
            let low = inner_name.to_ascii_lowercase();
            if !(low.ends_with(".db") || low.ends_with(".sqlite") || low.ends_with(".xml")) {
                continue;
            }
            let mut inner_bytes = Vec::new();
            file.by_ref()
                .take((MAX_BIBLE_BYTES + 1) as u64)
                .read_to_end(&mut inner_bytes)?;
            return import_bible_bytes(db, &inner_bytes, &inner_name, name_hint);
        }
        anyhow::bail!("ZIP archive does not contain a supported .db, .sqlite, or .xml Bible file");
    }

    let text = String::from_utf8(bytes.to_vec()).context("Unsupported Bible file encoding")?;
    let slug = Path::new(filename_hint)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("imported.xml");
    import_bible_xml(db, &text, name_hint, slug)
}

/// Downloads a Bible file (`.db`, `.zip`, or `.xml`) from a user-selected HTTP/HTTPS URL and imports it.
pub async fn download_and_import_bible(
    db: &LibraryDb,
    url: &str,
    name_hint: Option<&str>,
) -> Result<(i64, usize, String)> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        anyhow::bail!("Bible download URL must start with https:// or http://");
    }
    let clean_url = trimmed.replace(' ', "%20");
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .user_agent("GloryCast/0.2")
        .build()?;
    let resp = client.get(&clean_url).send().await?;
    if !resp.status().is_success() {
        anyhow::bail!("Download failed with HTTP {}", resp.status());
    }
    let bytes = resp.bytes().await?;
    let fname = clean_url
        .split('?')
        .next()
        .unwrap_or(&clean_url)
        .rsplit('/')
        .next()
        .unwrap_or("bible.db");
    import_bible_bytes(db, &bytes, fname, name_hint)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_verseview_js_catalog_entries() {
        let sample = r#"const l="https://www.verseview.com/downloads/bibledb/",re=[{language:"English",bibles:[{name:"King James Version",url:`${l}kjv.db`},{name:"ASV",url:`${l}english_asv.db`}]},{language:"Tamil",bibles:[{name:"Tamil BSI",url:`${l}tamil.db`}]},{language:"Marathi",bibles:[{name:"Marathi Bible",url:`${l}Marathi_Bible.zip`}]}];"#;
        let items = parse_verseview_catalog_js(sample);
        assert_eq!(items.len(), 4);
        assert_eq!(items[0].url, "https://www.verseview.com/downloads/bibledb/kjv.db");
        assert_eq!(items[2].recommended_font, "Baloo Thambi");
        assert_eq!(items[3].format, "zip_db");
    }

    #[test]
    fn imports_zefania_xml_bible() {
        let xml = r#"<?xml version="1.0" encoding="utf-8"?>
        <XMLBIBLE biblename="Test KJV">
          <INFORMATION><title>Test KJV</title><rights>Public Domain</rights></INFORMATION>
          <BIBLEBOOK bnumber="43" bname="John">
            <CHAPTER cnumber="3">
              <VERS vnumber="16">For God so loved the world.</VERS>
            </CHAPTER>
          </BIBLEBOOK>
        </XMLBIBLE>"#;
        let db = LibraryDb::open_in_memory().unwrap();
        let (vid, count, name) = import_bible_bytes(&db, xml.as_bytes(), "kjv.xml", None).unwrap();
        assert!(vid > 0);
        assert_eq!(count, 1);
        assert_eq!(name, "Test KJV");
        let v = db.get_single_verse(vid, 43, 3, 16).unwrap().unwrap();
        assert!(v.word.contains("God so loved"));
    }

    #[test]
    fn imports_standalone_verseview_sqlite_db() {
        let src_path = std::env::temp_dir().join(format!("vv-src-unit-{}.db", Uuid::new_v4()));
        {
            let conn = Connection::open(&src_path).unwrap();
            conn.execute_batch(
                "CREATE TABLE configuration (revision INTEGER, fonts TEXT, booknames TEXT, title TEXT, description TEXT, copyrights TEXT, sizefactor INTEGER);
                 CREATE TABLE words (wordId INTEGER PRIMARY KEY, word TEXT, bookNum INTEGER, chNum INTEGER, verseNum INTEGER);
                 INSERT INTO configuration VALUES (1, 'Cabin,Arial', '\"Genesis\",\"Exodus\"', 'KJV', 'King James Version', 'Public Domain', 0);
                 INSERT INTO words VALUES (1, 'In the beginning', 1, 1, 1);",
            )
            .unwrap();
        }
        let db = LibraryDb::open_in_memory().unwrap();
        let bytes = fs::read(&src_path).unwrap();
        let _ = fs::remove_file(&src_path);
        let (vid, count, name) = import_bible_bytes(&db, &bytes, "kjv.db", None).unwrap();
        assert!(vid > 0);
        assert_eq!(count, 1);
        assert!(name.contains("King James Version"));
        let v = db.get_single_verse(vid, 1, 1, 1).unwrap().unwrap();
        assert_eq!(v.word, "In the beginning");
    }
}
