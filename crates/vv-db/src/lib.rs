pub mod config_store;

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};

use anyhow::{Context, Result};
use rusqlite::{Connection, OptionalExtension, params};
use vv_core::{
    BibleSearchHit, BibleVerseRow, BibleVersionMeta, ChordRecord, CrossReferenceItem, SongRecord,
    SongSummary, strip_markup_for_search,
};

pub use config_store::*;

#[derive(Clone)]
pub struct LibraryDb {
    conn: Arc<Mutex<Connection>>,
}

impl LibraryDb {
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let conn = Connection::open(path.as_ref())
            .with_context(|| format!("failed to open sqlite db at {}", path.as_ref().display()))?;
        conn.execute_batch(include_str!("schema.sql"))?;
        conn.execute_batch(
            "PRAGMA synchronous = NORMAL;
             PRAGMA temp_store = MEMORY;
             PRAGMA cache_size = -16000;
             PRAGMA mmap_size = 67108864;",
        )?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    pub fn open_in_memory() -> Result<Self> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch(include_str!("schema.sql"))?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    pub fn with_conn<T>(&self, f: impl FnOnce(&mut Connection) -> Result<T>) -> Result<T> {
        let mut guard = self.conn.lock().map_err(|_| anyhow::anyhow!("DB mutex poisoned"))?;
        f(&mut guard)
    }

    // ---- Bible operations ----

    pub fn upsert_bible_version(
        &self,
        name: &str,
        file_slug: &str,
        selected_font: &str,
        copyright: &str,
        left_to_right: bool,
        booknames: &[String],
    ) -> Result<i64> {
        let bn_json = serde_json::to_string(booknames)?;
        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO bible_versions (name, file_slug, selected_font, copyright, left_to_right, booknames_json)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(file_slug) DO UPDATE SET
                    name = excluded.name,
                    selected_font = excluded.selected_font,
                    copyright = excluded.copyright,
                    left_to_right = excluded.left_to_right,
                    booknames_json = excluded.booknames_json",
                params![name, file_slug, selected_font, copyright, left_to_right as i64, bn_json],
            )?;
            let id: i64 = conn.query_row(
                "SELECT id FROM bible_versions WHERE file_slug = ?1",
                params![file_slug],
                |r| r.get(0),
            )?;
            Ok(id)
        })
    }

    pub fn list_bible_versions(&self) -> Result<Vec<BibleVersionMeta>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, name, file_slug, selected_font, copyright, left_to_right, booknames_json
                 FROM bible_versions ORDER BY id ASC",
            )?;
            let rows = stmt.query_map([], |row| {
                let bn_json: String = row.get(6)?;
                let booknames: Vec<String> = serde_json::from_str(&bn_json).unwrap_or_default();
                let ltr: i64 = row.get(5)?;
                Ok(BibleVersionMeta {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    file_slug: row.get(2)?,
                    selected_font: row.get(3)?,
                    copyright: row.get(4)?,
                    left_to_right: ltr != 0,
                    booknames,
                })
            })?;
            Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
        })
    }

    pub fn delete_bible_version(&self, version_id: i64) -> Result<usize> {
        self.with_conn(|conn| {
            Ok(conn.execute("DELETE FROM bible_versions WHERE id = ?1", params![version_id])?)
        })
    }

    pub fn update_bible_version_font(&self, version_id: i64, font: &str) -> Result<usize> {
        self.with_conn(|conn| {
            Ok(conn.execute(
                "UPDATE bible_versions SET selected_font = ?1 WHERE id = ?2",
                params![font, version_id],
            )?)
        })
    }

    pub fn get_chapter_verses(
        &self,
        version_id: i64,
        book: u8,
        chapter: u16,
    ) -> Result<Vec<BibleVerseRow>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT book, chapter, verse, word
                 FROM bible_verses
                 WHERE version_id = ?1 AND book = ?2 AND chapter = ?3
                 ORDER BY verse ASC",
            )?;
            let rows = stmt.query_map(params![version_id, book, chapter], |r| {
                Ok(BibleVerseRow {
                    book: r.get(0)?,
                    chapter: r.get(1)?,
                    verse: r.get(2)?,
                    word: r.get(3)?,
                })
            })?;
            Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
        })
    }

    pub fn get_single_verse(
        &self,
        version_id: i64,
        book: u8,
        chapter: u16,
        verse: u16,
    ) -> Result<Option<BibleVerseRow>> {
        self.with_conn(|conn| {
            Ok(conn
                .query_row(
                    "SELECT book, chapter, verse, word
                     FROM bible_verses
                     WHERE version_id = ?1 AND book = ?2 AND chapter = ?3 AND verse = ?4",
                    params![version_id, book, chapter, verse],
                    |r| {
                        Ok(BibleVerseRow {
                            book: r.get(0)?,
                            chapter: r.get(1)?,
                            verse: r.get(2)?,
                            word: r.get(3)?,
                        })
                    },
                )
                .optional()?)
        })
    }

    pub fn search_bible(
        &self,
        version_id: i64,
        query: &str,
        book_filter: Option<u8>,
        match_any_word: bool,
        limit: usize,
    ) -> Result<Vec<BibleSearchHit>> {
        let fts_query = build_safe_fts_query(query, match_any_word);
        self.with_conn(|conn| {
            if let Some(fq) = fts_query {
                let sql = if book_filter.is_some() {
                    "SELECT bv.version_id, bv.book, bv.chapter, bv.verse, bv.word, bm25(bible_verses_fts) AS rk
                     FROM bible_verses_fts
                     JOIN bible_verses bv ON bv.id = bible_verses_fts.rowid
                     WHERE bible_verses_fts MATCH ?1 AND bv.version_id = ?2 AND bv.book = ?3
                     ORDER BY rk ASC
                     LIMIT ?4"
                } else {
                    "SELECT bv.version_id, bv.book, bv.chapter, bv.verse, bv.word, bm25(bible_verses_fts) AS rk
                     FROM bible_verses_fts
                     JOIN bible_verses bv ON bv.id = bible_verses_fts.rowid
                     WHERE bible_verses_fts MATCH ?1 AND bv.version_id = ?2
                     ORDER BY rk ASC
                     LIMIT ?3"
                };
                let mut stmt = conn.prepare(sql)?;
                let mut hits = Vec::new();
                if let Some(book) = book_filter {
                    let rows = stmt.query_map(params![fq, version_id, book, limit as i64], map_bible_hit)?;
                    for r in rows {
                        hits.push(r?);
                    }
                } else {
                    let rows = stmt.query_map(params![fq, version_id, limit as i64], map_bible_hit)?;
                    for r in rows {
                        hits.push(r?);
                    }
                }
                if !hits.is_empty() {
                    return Ok(hits);
                }
            }

            // Parameterized LIKE fallback when FTS has punctuation or no prefix hits
            let like_pat = format!("%{}%", escape_like(query.trim()));
            let sql = if book_filter.is_some() {
                "SELECT version_id, book, chapter, verse, word, 0.0
                 FROM bible_verses
                 WHERE version_id = ?1 AND book = ?2 AND word LIKE ?3 ESCAPE '\\'
                 LIMIT ?4"
            } else {
                "SELECT version_id, book, chapter, verse, word, 0.0
                 FROM bible_verses
                 WHERE version_id = ?1 AND word LIKE ?2 ESCAPE '\\'
                 LIMIT ?3"
            };
            let mut stmt = conn.prepare(sql)?;
            if let Some(book) = book_filter {
                let rows = stmt.query_map(params![version_id, book, like_pat, limit as i64], map_bible_hit)?;
                Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
            } else {
                let rows = stmt.query_map(params![version_id, like_pat, limit as i64], map_bible_hit)?;
                Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
            }
        })
    }

    pub fn get_cross_references(
        &self,
        primary_version_id: i64,
        book: u8,
        chapter: u16,
        verse: u16,
    ) -> Result<Vec<CrossReferenceItem>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT cr.to_book, cr.to_start_ch, cr.to_start_v, cr.to_end_ch, cr.to_end_v, cr.weight,
                        COALESCE(bv.word, '')
                 FROM cross_references cr
                 LEFT JOIN bible_verses bv
                   ON bv.version_id = ?1
                  AND bv.book = cr.to_book
                  AND bv.chapter = cr.to_start_ch
                  AND bv.verse = cr.to_start_v
                 WHERE cr.from_book = ?2 AND cr.from_chapter = ?3 AND cr.from_verse = ?4
                 ORDER BY cr.weight DESC",
            )?;
            let rows = stmt.query_map(params![primary_version_id, book, chapter, verse], |r| {
                Ok(CrossReferenceItem {
                    book: r.get(0)?,
                    start_chapter: r.get(1)?,
                    start_verse: r.get(2)?,
                    end_chapter: r.get(3)?,
                    end_verse: r.get(4)?,
                    weight: r.get(5)?,
                    verse_text: r.get(6)?,
                })
            })?;
            Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
        })
    }

    // ---- Song operations ----

    pub fn list_song_categories(&self) -> Result<Vec<String>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare("SELECT DISTINCT cat FROM songs ORDER BY cat ASC")?;
            let rows = stmt.query_map([], |r| r.get(0))?;
            Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
        })
    }

    pub fn list_song_tags(&self, category: Option<&str>) -> Result<Vec<String>> {
        self.with_conn(|conn| {
            let mut out = Vec::new();
            if let Some(cat) = category.filter(|c| *c != "ALL") {
                let mut stmt = conn.prepare(
                    "SELECT DISTINCT tags FROM songs WHERE cat = ?1 AND tags != '' ORDER BY tags ASC",
                )?;
                for r in stmt.query_map(params![cat], |r| r.get::<_, String>(0))? {
                    out.push(r?);
                }
            } else {
                let mut stmt = conn.prepare("SELECT DISTINCT tags FROM songs WHERE tags != '' ORDER BY tags ASC")?;
                for r in stmt.query_map([], |r| r.get::<_, String>(0))? {
                    out.push(r?);
                }
            }
            Ok(out)
        })
    }

    pub fn list_songs(
        &self,
        category: Option<&str>,
        tag: Option<&str>,
        query: Option<&str>,
        search_mode: &str,
        limit: usize,
    ) -> Result<Vec<SongSummary>> {
        let cat_filter = category.filter(|c| !c.is_empty() && *c != "ALL");
        let tag_filter = tag.filter(|t| !t.is_empty() && *t != "ALL");
        let q_trim = query.map(str::trim).filter(|q| !q.is_empty());

        self.with_conn(|conn| {
            if let Some(q) = q_trim {
                if search_mode == "number" {
                    let like = format!("{}%", escape_like(q));
                    let mut stmt = conn.prepare(
                        "SELECT id, name, title2, cat, subcat, font, chordsavailable
                         FROM songs WHERE subcat LIKE ?1 ESCAPE '\\'
                         ORDER BY CAST(subcat AS INTEGER) ASC, name ASC LIMIT ?2",
                    )?;
                    let rows = stmt.query_map(params![like, limit as i64], map_song_summary)?;
                    return Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?);
                }

                if search_mode == "author" {
                    let like = format!("%{}%", escape_like(q));
                    let mut stmt = conn.prepare(
                        "SELECT id, name, title2, cat, subcat, font, chordsavailable
                         FROM songs WHERE copy LIKE ?1 ESCAPE '\\' ORDER BY name ASC LIMIT ?2",
                    )?;
                    let rows = stmt.query_map(params![like, limit as i64], map_song_summary)?;
                    return Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?);
                }

                // Try FTS5 first (covers Unicode Tamil/Malayalam/English + ASCII tokens cleanly)
                if let Some(fq) = build_safe_fts_query(q, false) {
                    let scoped = if search_mode == "title" {
                        format!("{{name title2}} : {fq}")
                    } else {
                        fq
                    };
                    let sql = if cat_filter.is_some() {
                        "SELECT s.id, s.name, s.title2, s.cat, s.subcat, s.font, s.chordsavailable
                         FROM songs_fts
                         JOIN songs s ON s.id = songs_fts.rowid
                         WHERE songs_fts MATCH ?1 AND s.cat = ?2
                         ORDER BY bm25(songs_fts) ASC, s.name ASC
                         LIMIT ?3"
                    } else {
                        "SELECT s.id, s.name, s.title2, s.cat, s.subcat, s.font, s.chordsavailable
                         FROM songs_fts
                         JOIN songs s ON s.id = songs_fts.rowid
                         WHERE songs_fts MATCH ?1
                         ORDER BY bm25(songs_fts) ASC, s.name ASC
                         LIMIT ?2"
                    };
                    let mut stmt = conn.prepare(sql)?;
                    let mut res = Vec::new();
                    if let Some(cat) = cat_filter {
                        for r in stmt.query_map(params![scoped, cat, limit as i64], map_song_summary)? {
                            res.push(r?);
                        }
                    } else {
                        for r in stmt.query_map(params![scoped, limit as i64], map_song_summary)? {
                            res.push(r?);
                        }
                    }
                    if !res.is_empty() {
                        return Ok(res);
                    }
                }

                // Fallback LIKE for legacy punctuation or partial mid-word substring
                let like = format!("%{}%", escape_like(q));
                let sql = if cat_filter.is_some() {
                    "SELECT id, name, title2, cat, subcat, font, chordsavailable FROM songs
                     WHERE (name LIKE ?1 ESCAPE '\\' OR title2 LIKE ?1 ESCAPE '\\' OR lyrics_plain LIKE ?1 ESCAPE '\\' OR lyrics2_plain LIKE ?1 ESCAPE '\\')
                       AND cat = ?2 ORDER BY name ASC LIMIT ?3"
                } else {
                    "SELECT id, name, title2, cat, subcat, font, chordsavailable FROM songs
                     WHERE (name LIKE ?1 ESCAPE '\\' OR title2 LIKE ?1 ESCAPE '\\' OR lyrics_plain LIKE ?1 ESCAPE '\\' OR lyrics2_plain LIKE ?1 ESCAPE '\\')
                     ORDER BY name ASC LIMIT ?2"
                };
                let mut stmt = conn.prepare(sql)?;
                if let Some(cat) = cat_filter {
                    let rows = stmt.query_map(params![like, cat, limit as i64], map_song_summary)?;
                    return Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?);
                } else {
                    let rows = stmt.query_map(params![like, limit as i64], map_song_summary)?;
                    return Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?);
                }
            }

            // Unfiltered / Category / Tag browse
            match (cat_filter, tag_filter) {
                (Some(cat), Some(t)) => {
                    let t_like = format!("%{}%", escape_like(t));
                    let mut stmt = conn.prepare(
                        "SELECT id, name, title2, cat, subcat, font, chordsavailable
                         FROM songs WHERE cat = ?1 AND tags LIKE ?2 ESCAPE '\\'
                         ORDER BY name ASC LIMIT ?3",
                    )?;
                    let rows = stmt.query_map(params![cat, t_like, limit as i64], map_song_summary)?;
                    Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
                }
                (Some(cat), None) => {
                    let mut stmt = conn.prepare(
                        "SELECT id, name, title2, cat, subcat, font, chordsavailable
                         FROM songs WHERE cat = ?1 ORDER BY name ASC LIMIT ?2",
                    )?;
                    let rows = stmt.query_map(params![cat, limit as i64], map_song_summary)?;
                    Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
                }
                (None, Some(t)) => {
                    let t_like = format!("%{}%", escape_like(t));
                    let mut stmt = conn.prepare(
                        "SELECT id, name, title2, cat, subcat, font, chordsavailable
                         FROM songs WHERE tags LIKE ?1 ESCAPE '\\' ORDER BY name ASC LIMIT ?2",
                    )?;
                    let rows = stmt.query_map(params![t_like, limit as i64], map_song_summary)?;
                    Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
                }
                (None, None) => {
                    let mut stmt = conn.prepare(
                        "SELECT id, name, title2, cat, subcat, font, chordsavailable
                         FROM songs ORDER BY name ASC LIMIT ?1",
                    )?;
                    let rows = stmt.query_map(params![limit as i64], map_song_summary)?;
                    Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
                }
            }
        })
    }

    pub fn get_song(&self, id: i64) -> Result<Option<SongRecord>> {
        self.with_conn(|conn| {
            Ok(conn
                .query_row(
                    "SELECT id, name, title2, cat, subcat, font, font2, lyrics, lyrics2,
                            slideseq, key, tags, copy, notes, yvideo, bkgndfname, timestamp,
                            rating, chordsavailable, usagecount
                     FROM songs WHERE id = ?1",
                    params![id],
                    map_song_record,
                )
                .optional()?)
        })
    }

    pub fn increment_song_usage(&self, song_id: i64) -> Result<()> {
        self.with_conn(|conn| {
            conn.execute(
                "UPDATE songs SET usagecount = usagecount + 1 WHERE id = ?1",
                params![song_id],
            )?;
            Ok(())
        })
    }

    /// Searches songs by song number (`subcat`), title/title2 (`songs_fts`), and
    /// opening/signature lyric phrases (`lyrics_plain`, `lyrics2_plain`),
    /// returning `(SongRecord, score)` sorted descending by score and `usagecount`.
    pub fn search_songs_for_recognition(
        &self,
        query: &str,
        limit: usize,
    ) -> Result<Vec<(SongRecord, f32)>> {
        let q_trim = query.trim();
        if q_trim.is_empty() || limit == 0 {
            return Ok(Vec::new());
        }

        let q_tokens = extract_recognition_tokens(q_trim, false);
        let explicit_num = extract_explicit_song_number(q_trim);
        if q_tokens.is_empty() && explicit_num.is_none() {
            return Ok(Vec::new());
        }

        let mut best: HashMap<i64, (SongRecord, f32)> = HashMap::new();
        let fetch_limit = (limit.saturating_mul(3)).max(15) as i64;
        let q_norm = q_tokens.join(" ");

        self.with_conn(|conn| {
            // 1. Exact subcat number match ("45", "#45", "Song 45", "Hymn 12")
            if let Some(ref num_str) = explicit_num {
                let mut stmt = conn.prepare(
                    "SELECT id, name, title2, cat, subcat, font, font2, lyrics, lyrics2,
                            slideseq, key, tags, copy, notes, yvideo, bkgndfname, timestamp,
                            rating, chordsavailable, usagecount
                     FROM songs
                     WHERE subcat = ?1
                        OR (subcat != '' AND LTRIM(subcat, '0') = LTRIM(?1, '0') AND subcat GLOB '[0-9]*')
                     ORDER BY usagecount DESC, name ASC
                     LIMIT ?2",
                )?;
                for r in stmt.query_map(params![num_str, fetch_limit], map_song_record)? {
                    let song = r?;
                    let score = (0.95 + (song.usagecount.clamp(0, 100) as f32) * 0.0004).min(0.99);
                    record_song_score(&mut best, song, score);
                }
            }

            // 2. Title / Title2 FTS5 match + prefix/exact title bonus + usagecount tiebreaker
            let mut title_hits_found = 0usize;
            for match_any in [false, true] {
                if match_any && q_tokens.len() <= 1 {
                    continue;
                }
                if let Some(fq) = build_recognition_fts_query(&q_tokens, match_any) {
                    let scoped = format!("{{name title2}} : {fq}");
                    let mut stmt = conn.prepare(
                        "SELECT s.id, s.name, s.title2, s.cat, s.subcat, s.font, s.font2, s.lyrics, s.lyrics2,
                                s.slideseq, s.key, s.tags, s.copy, s.notes, s.yvideo, s.bkgndfname, s.timestamp,
                                s.rating, s.chordsavailable, s.usagecount
                         FROM songs_fts
                         JOIN songs s ON s.id = songs_fts.rowid
                         WHERE songs_fts MATCH ?1
                         ORDER BY bm25(songs_fts) ASC, s.usagecount DESC, s.name ASC
                         LIMIT ?2",
                    )?;
                    for r in stmt.query_map(params![scoped, fetch_limit], map_song_record)? {
                        let song = r?;
                        title_hits_found += 1;
                        let score = score_song_title_match(&q_norm, &q_tokens, &song);
                        record_song_score(&mut best, song, score);
                    }
                    if !match_any && title_hits_found >= limit {
                        break;
                    }
                }
            }

            if title_hits_found == 0 && !q_norm.is_empty() {
                let like = format!("%{}%", escape_like(&q_norm));
                let mut stmt = conn.prepare(
                    "SELECT id, name, title2, cat, subcat, font, font2, lyrics, lyrics2,
                            slideseq, key, tags, copy, notes, yvideo, bkgndfname, timestamp,
                            rating, chordsavailable, usagecount
                     FROM songs
                     WHERE LOWER(name) LIKE ?1 ESCAPE '\\' OR LOWER(title2) LIKE ?1 ESCAPE '\\'
                     ORDER BY usagecount DESC, name ASC
                     LIMIT ?2",
                )?;
                for r in stmt.query_map(params![like, fetch_limit], map_song_record)? {
                    let song = r?;
                    let score = score_song_title_match(&q_norm, &q_tokens, &song);
                    record_song_score(&mut best, song, score);
                }
            }

            // 3. Signature lyric phrase matches on songs_fts (lyrics_plain, lyrics2_plain)
            let lyric_tokens = extract_recognition_tokens(q_trim, true);
            if !lyric_tokens.is_empty() {
                let mut lyric_hits_found = 0usize;
                for match_any in [false, true] {
                    if match_any && lyric_tokens.len() <= 1 {
                        continue;
                    }
                    if let Some(fq) = build_recognition_fts_query(&lyric_tokens, match_any) {
                        let scoped = format!("{{lyrics_plain lyrics2_plain}} : {fq}");
                        let mut stmt = conn.prepare(
                            "SELECT s.id, s.name, s.title2, s.cat, s.subcat, s.font, s.font2, s.lyrics, s.lyrics2,
                                    s.slideseq, s.key, s.tags, s.copy, s.notes, s.yvideo, s.bkgndfname, s.timestamp,
                                    s.rating, s.chordsavailable, s.usagecount
                             FROM songs_fts
                             JOIN songs s ON s.id = songs_fts.rowid
                             WHERE songs_fts MATCH ?1
                             ORDER BY bm25(songs_fts) ASC, s.usagecount DESC, s.name ASC
                             LIMIT ?2",
                        )?;
                        for r in stmt.query_map(params![scoped, fetch_limit], map_song_record)? {
                            let song = r?;
                            lyric_hits_found += 1;
                            let score = score_song_lyric_match(&q_norm, &lyric_tokens, &song);
                            record_song_score(&mut best, song, score);
                        }
                        if !match_any && lyric_hits_found >= limit {
                            break;
                        }
                    }
                }

                if lyric_hits_found == 0 && q_norm.chars().count() >= 4 {
                    let like = format!("%{}%", escape_like(&q_norm));
                    let mut stmt = conn.prepare(
                        "SELECT id, name, title2, cat, subcat, font, font2, lyrics, lyrics2,
                                slideseq, key, tags, copy, notes, yvideo, bkgndfname, timestamp,
                                rating, chordsavailable, usagecount
                         FROM songs
                         WHERE LOWER(lyrics_plain) LIKE ?1 ESCAPE '\\' OR LOWER(lyrics2_plain) LIKE ?1 ESCAPE '\\'
                         ORDER BY usagecount DESC, name ASC
                         LIMIT ?2",
                    )?;
                    for r in stmt.query_map(params![like, fetch_limit], map_song_record)? {
                        let song = r?;
                        let score = score_song_lyric_match(&q_norm, &lyric_tokens, &song);
                        record_song_score(&mut best, song, score);
                    }
                }
            }

            Ok(())
        })?;

        let mut ranked: Vec<(SongRecord, f32)> = best.into_values().collect();
        ranked.sort_by(|a, b| {
            b.1.partial_cmp(&a.1)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| b.0.usagecount.cmp(&a.0.usagecount))
                .then_with(|| a.0.name.cmp(&b.0.name))
        });
        ranked.truncate(limit);
        Ok(ranked)
    }

    pub fn upsert_song(&self, s: &SongRecord) -> Result<i64> {
        let lp1 = strip_markup_for_search(&s.lyrics);
        let lp2 = strip_markup_for_search(&s.lyrics2);
        self.with_conn(|conn| {
            if s.id > 0 {
                conn.execute(
                    "UPDATE songs SET
                        name=?1, title2=?2, cat=?3, subcat=?4, font=?5, font2=?6,
                        lyrics=?7, lyrics2=?8, lyrics_plain=?9, lyrics2_plain=?10,
                        slideseq=?11, key=?12, tags=?13, copy=?14, notes=?15, yvideo=?16,
                        bkgndfname=?17, timestamp=?18, rating=?19, chordsavailable=?20, usagecount=?21
                     WHERE id=?22",
                    params![
                        s.name, s.title2, s.category, s.subcat, s.font, s.font2,
                        s.lyrics, s.lyrics2, lp1, lp2,
                        s.slideseq, s.key, s.tags, s.copy, s.notes, s.yvideo,
                        s.bkgndfname, s.timestamp, s.rating, s.chordsavailable as i64, s.usagecount,
                        s.id
                    ],
                )?;
                Ok(s.id)
            } else {
                conn.execute(
                    "INSERT INTO songs (
                        name, title2, cat, subcat, font, font2, lyrics, lyrics2,
                        lyrics_plain, lyrics2_plain, slideseq, key, tags, copy, notes,
                        yvideo, bkgndfname, timestamp, rating, chordsavailable, usagecount
                     ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21)",
                    params![
                        s.name, s.title2, s.category, s.subcat, s.font, s.font2,
                        s.lyrics, s.lyrics2, lp1, lp2,
                        s.slideseq, s.key, s.tags, s.copy, s.notes, s.yvideo,
                        s.bkgndfname, s.timestamp, s.rating, s.chordsavailable as i64, s.usagecount
                    ],
                )?;
                Ok(conn.last_insert_rowid())
            }
        })
    }

    pub fn delete_song(&self, id: i64) -> Result<usize> {
        self.with_conn(|conn| Ok(conn.execute("DELETE FROM songs WHERE id = ?1", params![id])?))
    }

    pub fn delete_song_category(&self, category: &str) -> Result<usize> {
        self.with_conn(|conn| {
            Ok(conn.execute("DELETE FROM songs WHERE cat = ?1", params![category])?)
        })
    }

    // ---- Chord operations ----

    pub fn get_chords_for_song(&self, songnum: Option<&str>, title: Option<&str>) -> Result<Vec<ChordRecord>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, title, lyrics, chords, key, chordsby, timestamp, bpm, notes,
                        timesignature, rhythm, complexity, tags, rating, original, usagecount,
                        category, additional, songnum
                 FROM chords
                 WHERE (?1 != '' AND songnum = ?1) OR (?2 != '' AND title = ?2)
                 ORDER BY id ASC",
            )?;
            let rows = stmt.query_map(
                params![songnum.unwrap_or(""), title.unwrap_or("")],
                map_chord_record,
            )?;
            Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
        })
    }

    pub fn list_all_chords(&self) -> Result<Vec<ChordRecord>> {
        self.with_conn(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, title, lyrics, chords, key, chordsby, timestamp, bpm, notes,
                        timesignature, rhythm, complexity, tags, rating, original, usagecount,
                        category, additional, songnum
                 FROM chords ORDER BY title ASC, songnum ASC",
            )?;
            let rows = stmt.query_map([], map_chord_record)?;
            Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
        })
    }

    pub fn upsert_chord(&self, c: &ChordRecord) -> Result<i64> {
        self.with_conn(|conn| {
            if c.id > 0 {
                conn.execute(
                    "UPDATE chords SET
                        title=?1, lyrics=?2, chords=?3, key=?4, chordsby=?5, timestamp=?6,
                        bpm=?7, notes=?8, timesignature=?9, rhythm=?10, complexity=?11,
                        tags=?12, rating=?13, original=?14, usagecount=?15, category=?16,
                        additional=?17, songnum=?18
                     WHERE id=?19",
                    params![
                        c.title, c.lyrics, c.chords, c.key, c.chordsby, c.timestamp,
                        c.bpm, c.notes, c.timesignature, c.rhythm, c.complexity,
                        c.tags, c.rating, c.original as i64, c.usagecount, c.category,
                        c.additional, c.songnum, c.id
                    ],
                )?;
                Ok(c.id)
            } else {
                conn.execute(
                    "INSERT INTO chords (
                        title, lyrics, chords, key, chordsby, timestamp, bpm, notes,
                        timesignature, rhythm, complexity, tags, rating, original,
                        usagecount, category, additional, songnum
                     ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18)",
                    params![
                        c.title, c.lyrics, c.chords, c.key, c.chordsby, c.timestamp,
                        c.bpm, c.notes, c.timesignature, c.rhythm, c.complexity,
                        c.tags, c.rating, c.original as i64, c.usagecount, c.category,
                        c.additional, c.songnum
                    ],
                )?;
                Ok(conn.last_insert_rowid())
            }
        })
    }

    pub fn delete_chord(&self, id: i64) -> Result<usize> {
        self.with_conn(|conn| Ok(conn.execute("DELETE FROM chords WHERE id = ?1", params![id])?))
    }

    pub fn suggest_song_titles(&self, query: &str, limit: usize) -> Result<Vec<String>> {
        let q = query.trim();
        if q.is_empty() {
            return Ok(Vec::new());
        }
        let max_out = limit.clamp(1, 50);
        let candidates: Vec<String> = self.with_conn(|conn| {
            let prefix_chars: String = q.chars().take(2).collect();
            let like_pattern = format!("%{}%", escape_like(&prefix_chars));
            let mut stmt = conn.prepare(
                "SELECT DISTINCT name FROM songs
                 WHERE name LIKE ?1 ESCAPE '\\' OR title2 LIKE ?1 ESCAPE '\\'
                 ORDER BY usagecount DESC, name ASC LIMIT 250",
            )?;
            let rows = stmt.query_map(params![like_pattern], |r| r.get::<_, String>(0))?;
            Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
        })?;
        let suggestions = vv_core::suggest_close_titles(q, &candidates, 3)
            .into_iter()
            .take(max_out)
            .map(str::to_string)
            .collect();
        Ok(suggestions)
    }

    pub fn stats(&self) -> Result<(i64, i64, i64, i64)> {
        self.with_conn(|conn| {
            let b_ver: i64 = conn.query_row("SELECT COUNT(*) FROM bible_versions", [], |r| r.get(0))?;
            let b_vrs: i64 = conn.query_row("SELECT COUNT(*) FROM bible_verses", [], |r| r.get(0))?;
            let s_cnt: i64 = conn.query_row("SELECT COUNT(*) FROM songs", [], |r| r.get(0))?;
            let c_cnt: i64 = conn.query_row("SELECT COUNT(*) FROM chords", [], |r| r.get(0))?;
            Ok((b_ver, b_vrs, s_cnt, c_cnt))
        })
    }
}

fn map_bible_hit(r: &rusqlite::Row<'_>) -> rusqlite::Result<BibleSearchHit> {
    Ok(BibleSearchHit {
        version_id: r.get(0)?,
        book: r.get(1)?,
        chapter: r.get(2)?,
        verse: r.get(3)?,
        word: r.get(4)?,
        rank: r.get(5)?,
    })
}

fn map_song_record(r: &rusqlite::Row<'_>) -> rusqlite::Result<SongRecord> {
    let chords_avail: i64 = r.get(18)?;
    Ok(SongRecord {
        id: r.get(0)?,
        name: r.get(1)?,
        title2: r.get(2)?,
        category: r.get(3)?,
        subcat: r.get(4)?,
        font: r.get(5)?,
        font2: r.get(6)?,
        lyrics: r.get(7)?,
        lyrics2: r.get(8)?,
        slideseq: r.get(9)?,
        key: r.get(10)?,
        tags: r.get(11)?,
        copy: r.get(12)?,
        notes: r.get(13)?,
        yvideo: r.get(14)?,
        bkgndfname: r.get(15)?,
        timestamp: r.get(16)?,
        rating: r.get(17)?,
        chordsavailable: chords_avail != 0,
        usagecount: r.get(19)?,
    })
}

fn map_song_summary(r: &rusqlite::Row<'_>) -> rusqlite::Result<SongSummary> {
    let ca: i64 = r.get(6)?;
    Ok(SongSummary {
        id: r.get(0)?,
        name: r.get(1)?,
        title2: r.get(2)?,
        category: r.get(3)?,
        subcat: r.get(4)?,
        font: r.get(5)?,
        chordsavailable: ca != 0,
    })
}

fn map_chord_record(r: &rusqlite::Row<'_>) -> rusqlite::Result<ChordRecord> {
    let orig: i64 = r.get(14)?;
    Ok(ChordRecord {
        id: r.get(0)?,
        title: r.get(1)?,
        lyrics: r.get(2)?,
        chords: r.get(3)?,
        key: r.get(4)?,
        chordsby: r.get(5)?,
        timestamp: r.get(6)?,
        bpm: r.get(7)?,
        notes: r.get(8)?,
        timesignature: r.get(9)?,
        rhythm: r.get(10)?,
        complexity: r.get(11)?,
        tags: r.get(12)?,
        rating: r.get(13)?,
        original: orig != 0,
        usagecount: r.get(15)?,
        category: r.get(16)?,
        additional: r.get(17)?,
        songnum: r.get(18)?,
    })
}

pub fn build_safe_fts_query(raw: &str, match_any: bool) -> Option<String> {
    let tokens: Vec<String> = raw
        .split_whitespace()
        .map(|w| {
            w.chars()
                .filter(|&c| vv_core::is_indic_or_alnum(c))
                .collect::<String>()
        })
        .filter(|w| w.chars().count() >= 2)
        .map(|w| format!("\"{w}\"*"))
        .collect();
    if tokens.is_empty() {
        None
    } else if match_any {
        Some(tokens.join(" OR "))
    } else {
        Some(tokens.join(" AND "))
    }
}

fn escape_like(input: &str) -> String {
    input
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

const RECOGNITION_STOP_WORDS: &[&str] = &[
    "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from", "he", "his", "hymn",
    "in", "into", "is", "it", "let", "lets", "me", "my", "now", "number", "of", "on", "or",
    "our", "please", "she", "sing", "so", "song", "that", "the", "their", "them", "they", "this",
    "to", "today", "together", "unto", "us", "was", "we", "were", "will", "with", "worship",
    "you", "your",
];

fn extract_recognition_tokens(raw: &str, filter_stopwords: bool) -> Vec<String> {
    let all: Vec<String> = raw
        .split_whitespace()
        .map(|w| {
            w.chars()
                .filter(|&c| vv_core::is_indic_or_alnum(c))
                .collect::<String>()
                .to_lowercase()
        })
        .filter(|w| !w.is_empty())
        .collect();
    if !filter_stopwords {
        return all;
    }
    let filtered: Vec<String> = all
        .iter()
        .filter(|w| w.chars().count() >= 2 && !RECOGNITION_STOP_WORDS.contains(&w.as_str()))
        .cloned()
        .collect();
    if filtered.is_empty() { all } else { filtered }
}

fn build_recognition_fts_query(tokens: &[String], match_any: bool) -> Option<String> {
    let quoted: Vec<String> = tokens
        .iter()
        .filter(|w| w.chars().count() >= 2)
        .map(|w| format!("\"{w}\"*"))
        .collect();
    if quoted.is_empty() {
        None
    } else if match_any {
        Some(quoted.join(" OR "))
    } else {
        Some(quoted.join(" AND "))
    }
}

fn extract_explicit_song_number(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let stripped_hash = trimmed.strip_prefix('#').unwrap_or(trimmed).trim();
    if !stripped_hash.is_empty() && stripped_hash.chars().all(|c| c.is_ascii_digit()) {
        return Some(stripped_hash.to_string());
    }

    let tokens: Vec<String> = trimmed
        .split_whitespace()
        .map(|t| {
            t.trim_matches(|c: char| !vv_core::is_indic_or_alnum(c) && c != '#')
                .to_lowercase()
        })
        .filter(|t| !t.is_empty())
        .collect();

    for (idx, tok) in tokens.iter().enumerate() {
        if let Some(rest) = tok.strip_prefix('#')
            && !rest.is_empty()
            && rest.chars().all(|c| c.is_ascii_digit())
        {
            return Some(rest.to_string());
        }
        if matches!(tok.as_str(), "song" | "hymn" | "chorus") {
            let mut cursor = idx + 1;
            if cursor < tokens.len() && matches!(tokens[cursor].as_str(), "number" | "no") {
                cursor += 1;
            }
            if let Some(next_tok) = tokens.get(cursor) {
                let num = next_tok.strip_prefix('#').unwrap_or(next_tok);
                if !num.is_empty() && num.chars().all(|c| c.is_ascii_digit()) {
                    return Some(num.to_string());
                }
            }
        }
    }
    None
}

fn record_song_score(best: &mut HashMap<i64, (SongRecord, f32)>, song: SongRecord, score: f32) {
    match best.get_mut(&song.id) {
        Some(entry) => {
            if score > entry.1 {
                entry.1 = score;
            }
        }
        None => {
            best.insert(song.id, (song, score));
        }
    }
}

fn score_song_title_match(q_norm: &str, q_tokens: &[String], song: &SongRecord) -> f32 {
    let usage_bonus = (song.usagecount.clamp(0, 200) as f32) * 0.00025;
    let mut best_base = 0.42f32;

    for raw_title in [&song.name, &song.title2] {
        let title_tokens = extract_recognition_tokens(raw_title, false);
        if title_tokens.is_empty() {
            continue;
        }
        let title_norm = title_tokens.join(" ");
        if title_norm == q_norm {
            best_base = best_base.max(0.94);
            continue;
        }
        if !q_norm.is_empty()
            && (title_norm.starts_with(q_norm)
                || (title_norm.chars().count() >= 4 && q_norm.starts_with(&title_norm)))
        {
            best_base = best_base.max(0.87);
        } else if q_norm.chars().count() >= 4 && title_norm.contains(q_norm) {
            best_base = best_base.max(0.81);
        }

        let overlap = title_tokens
            .iter()
            .filter(|tt| q_tokens.iter().any(|qt| qt == *tt || qt.starts_with(tt.as_str())))
            .count();
        let coverage = overlap as f32 / (title_tokens.len().max(1) as f32);
        let tok_score = if overlap == title_tokens.len() {
            0.84
        } else {
            0.40 + coverage * 0.36
        };
        best_base = best_base.max(tok_score);
    }

    (best_base + usage_bonus).min(0.97)
}

fn score_song_lyric_match(q_norm: &str, lyric_tokens: &[String], song: &SongRecord) -> f32 {
    let usage_bonus = (song.usagecount.clamp(0, 200) as f32) * 0.0002;
    let l1_plain = strip_markup_for_search(&song.lyrics);
    let l2_plain = strip_markup_for_search(&song.lyrics2);
    let combined_tokens = extract_recognition_tokens(&format!("{l1_plain} {l2_plain}"), true);
    if combined_tokens.is_empty() || lyric_tokens.is_empty() {
        return 0.40;
    }

    let overlap = lyric_tokens
        .iter()
        .filter(|qt| combined_tokens.iter().any(|lt| lt == *qt))
        .count();
    let ratio = overlap as f32 / (lyric_tokens.len().max(1) as f32);

    let opening1: String = l1_plain.to_lowercase().chars().take(120).collect();
    let opening2: String = l2_plain.to_lowercase().chars().take(120).collect();
    let opening_hits = lyric_tokens
        .iter()
        .filter(|qt| opening1.contains(qt.as_str()) || opening2.contains(qt.as_str()))
        .count();
    let opening_bonus = if (!q_norm.is_empty()
        && (opening1.contains(q_norm) || opening2.contains(q_norm)))
        || opening_hits >= 2
    {
        0.06
    } else {
        0.0
    };

    (0.42 + ratio * 0.38 + opening_bonus + usage_bonus).min(0.86)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fts5_search_and_sqli_safety() {
        let db = LibraryDb::open_in_memory().unwrap();
        let vid = db
            .upsert_bible_version("English KJV", "kjv.db", "Cabin", "Public Domain", true, &["Genesis".to_string()])
            .unwrap();
        db.with_conn(|conn| {
            conn.execute(
                "INSERT INTO bible_verses(version_id, book, chapter, verse, word) VALUES (?1, 43, 3, 16, ?2)",
                params![vid, "For God so loved the world, that he gave his only begotten Son"],
            )?;
            Ok(())
        })
        .unwrap();

        let hits = db.search_bible(vid, "loved world", None, false, 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].verse, 16);

        // Injection payload must return cleanly with zero SQL error
        let inj = db.search_bible(vid, "' OR 1=1 --", None, false, 10).unwrap();
        assert!(inj.is_empty());

        // Tamil search must preserve combining vowel marks and pulli
        db.with_conn(|conn| {
            conn.execute(
                "INSERT INTO bible_verses(version_id, book, chapter, verse, word) VALUES (?1, 43, 3, 17, ?2)",
                params![vid, "தேவன் தம்முடைய ஒரேபேறான குமாரனை அன்புகூர்ந்தார்"],
            )?;
            Ok(())
        })
        .unwrap();
        let tamil_q = build_safe_fts_query("தேவன் அன்புகூர்ந்தார்", false).unwrap();
        assert!(tamil_q.contains("தேவன்") && tamil_q.contains("அன்புகூர்ந்தார்"));
        let tamil_hits = db.search_bible(vid, "தேவன் அன்புகூர்ந்தார்", None, false, 10).unwrap();
        assert_eq!(tamil_hits.len(), 1);
        assert_eq!(tamil_hits[0].verse, 17);
    }

    fn make_test_song(
        name: &str,
        title2: &str,
        subcat: &str,
        lyrics: &str,
        usagecount: i32,
    ) -> SongRecord {
        SongRecord {
            id: 0,
            name: name.to_string(),
            title2: title2.to_string(),
            category: "Worship".to_string(),
            subcat: subcat.to_string(),
            font: "Cabin".to_string(),
            font2: "Baloo Thambi".to_string(),
            lyrics: lyrics.to_string(),
            lyrics2: String::new(),
            slideseq: String::new(),
            key: "G".to_string(),
            tags: String::new(),
            copy: "Public Domain".to_string(),
            notes: String::new(),
            yvideo: String::new(),
            bkgndfname: String::new(),
            timestamp: String::new(),
            rating: 0,
            chordsavailable: false,
            usagecount,
        }
    }

    #[test]
    fn song_recognition_ranking_and_usage_increment() {
        let db = LibraryDb::open_in_memory().unwrap();
        let id1 = db
            .upsert_song(&make_test_song(
                "Grace Unmeasured",
                "",
                "12",
                "Vast unmeasured boundless free<BR>Grace poured out on Calvary",
                1,
            ))
            .unwrap();
        let id2 = db
            .upsert_song(&make_test_song(
                "Amazing Grace",
                "அதிசய கிருபை",
                "45",
                "Amazing grace how sweet the sound<BR>That saved a wretch like me",
                0,
            ))
            .unwrap();
        let id3 = db
            .upsert_song(&make_test_song(
                "Grace Flows Down",
                "",
                "46",
                "Grace flows down like a river",
                5,
            ))
            .unwrap();

        // Increment usagecount and verify persistence
        db.increment_song_usage(id2).unwrap();
        db.increment_song_usage(id2).unwrap();
        assert_eq!(db.get_song(id2).unwrap().unwrap().usagecount, 2);

        // 1. Subcat number recognition
        let by_num = db.search_songs_for_recognition("Song 45", 5).unwrap();
        assert_eq!(by_num[0].0.id, id2);
        assert!(by_num[0].1 >= 0.94);

        // 2. Exact title match outranks partial title matches
        let by_title = db.search_songs_for_recognition("Amazing Grace", 5).unwrap();
        assert_eq!(by_title[0].0.id, id2);
        assert!(by_title[0].1 >= 0.90);

        // 3. Usage tiebreaker boosts frequently sung songs when querying generic prefix "Grace"
        let by_prefix = db.search_songs_for_recognition("Grace", 5).unwrap();
        assert!(by_prefix.iter().any(|(s, _)| s.id == id3));
        assert!(by_prefix.iter().any(|(s, _)| s.id == id1));

        // 4. Opening lyric phrase match
        let by_lyric = db
            .search_songs_for_recognition("saved a wretch like me", 5)
            .unwrap();
        assert_eq!(by_lyric[0].0.id, id2);

        // 5. Tamil title2 recognition
        let by_tamil = db.search_songs_for_recognition("அதிசய கிருபை", 5).unwrap();
        assert_eq!(by_tamil[0].0.id, id2);

        // 6. SQL / FTS5 injection safety
        let inj = db
            .search_songs_for_recognition("' OR 1=1 -- \"*()", 5)
            .unwrap();
        assert!(inj.is_empty());
    }
}
