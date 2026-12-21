use std::collections::{HashMap, HashSet};

use chrono::Utc;
use once_cell::sync::Lazy;
use regex::Regex;
use uuid::Uuid;
use vv_core::{
    CandidateTargetKind, DetectionCandidate, MatchKind, SongRecord, book_meta,
    extract_spoken_refs, parse_song_slides_with_options, strip_markup_for_search,
    suggest_close_titles,
};
use vv_db::LibraryDb;

const STOP_WORDS: &[&str] = &[
    "a", "an", "and", "are", "as", "at", "be", "bible", "but", "by", "chapter", "for", "from",
    "he", "his", "in", "into", "is", "it", "me", "my", "of", "on", "open", "or", "our", "please",
    "read", "said", "says", "she", "so", "that", "the", "their", "them", "they", "this", "to",
    "turn", "unto", "us", "verse", "was", "we", "were", "what", "when", "where", "which", "who",
    "will", "with", "you", "your",
];

const SONG_FILLER_WORDS: &[&str] = &[
    "sing", "song", "hymn", "chorus", "worship", "praise", "let", "lets", "together", "today",
    "now", "number", "no", "called", "titled", "please", "everyone", "church", "amen",
];

static SONG_NUM_TRIGGER_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(
        r"(?i)\b(?:(?:song|hymn|chorus|praise)\s*(?:number|no\.?|#)?|(?:let'?s|let\s+us)\s+sing\s+(?:song\s+)?(?:number|no\.?|#)|sing\s+(?:number|no\.?|#))\s*#?(\d+)\b|(?:^|\s)#(\d+)\b",
    )
    .unwrap()
});

static SONG_TITLE_TRIGGER_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(
        r"(?i)\b(?:let'?s\s+sing|let\s+us\s+sing|we(?:'ll|\s+will|\s+are\s+going\s+to|\s+gonna)\s+sing|sing(?:\s+together)?|worship\s+with|worship\s+song|opening\s+song|closing\s+song|special\s+song|turn\s+to\s+song|song\s+(?:called|titled)|hymn\s+(?:called|titled)|hymn|song)\b\s*[:\-–—]?\s*(.+)",
    )
    .unwrap()
});

static LEADING_NUM_PREFIX_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"(?i)^(?:(?:song|number|no\.?)\s*)*#?\d+\s*[:\-–—]?\s*").unwrap());

static TRAILING_FILLER_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?i)(?:\s+(?:please|today|together|now|everyone|church|amen))+$").unwrap()
});

pub fn detect_verses_from_transcript(
    db: &LibraryDb,
    version_id: i64,
    transcript: &str,
    min_confidence: f32,
) -> Vec<DetectionCandidate> {
    let trimmed = transcript.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }

    let now_ms = Utc::now().timestamp_millis();
    let mut candidates: Vec<DetectionCandidate> = Vec::new();
    let mut seen: HashSet<(u8, u16, u16)> = HashSet::new();

    // 1. Explicit or spoken Bible references ("John 3:16", "first john four eight", "yovan 3 16")
    for m in extract_spoken_refs(trimmed) {
        if m.confidence < min_confidence {
            continue;
        }
        let r = &m.reference;
        if seen.insert((r.book, r.chapter, r.verse)) {
            let preview_text = db
                .get_single_verse(version_id, r.book, r.chapter, r.verse)
                .ok()
                .flatten()
                .map(|v| v.word)
                .unwrap_or_default();
            let bname = book_meta(r.book).map(|b| b.english).unwrap_or("Book");
            candidates.push(DetectionCandidate {
                id: Uuid::new_v4().to_string(),
                kind: CandidateTargetKind::Verse,
                transcript_snippet: m.matched_phrase,
                book: r.book,
                chapter: r.chapter,
                verse: r.verse,
                end_verse: r.end_verse,
                song_id: None,
                title: String::new(),
                ref_label: format!("{bname} {}:{}", r.chapter, r.verse),
                preview_text,
                confidence: m.confidence,
                match_kind: MatchKind::SpokenReference,
                detected_at_ms: now_ms,
            });
        }
    }

    // 2. Spoken phrase / Bible quote matching via FTS5
    let words: Vec<String> = trimmed
        .split_whitespace()
        .map(|w| {
            w.chars()
                .filter(|&c| vv_core::is_indic_or_alnum(c))
                .collect::<String>()
                .to_lowercase()
        })
        .filter(|w| w.chars().count() >= 3 && !STOP_WORDS.contains(&w.as_str()))
        .collect();

    if words.len() >= 3 {
        let fts_terms = words.join(" ");
        if let Ok(hits) = db.search_bible(version_id, &fts_terms, None, true, 12) {
            let query_set: HashSet<&str> = words.iter().map(String::as_str).collect();
            let mut scored: Vec<(f32, vv_core::BibleSearchHit)> = hits
                .into_iter()
                .filter_map(|hit| {
                    let verse_words: HashSet<String> = hit
                        .word
                        .split_whitespace()
                        .map(|w| {
                            w.chars()
                                .filter(|&c| vv_core::is_indic_or_alnum(c))
                                .collect::<String>()
                                .to_lowercase()
                        })
                        .filter(|w| w.chars().count() >= 3)
                        .collect();
                    let overlap = query_set
                        .iter()
                        .filter(|&&qw| verse_words.contains(qw))
                        .count();
                    let ratio = overlap as f32 / (query_set.len().max(1) as f32);
                    // Require at least 3 overlapping meaningful words & strong proportion
                    if overlap >= 3 && ratio >= 0.45 {
                        let conf = (0.45 + ratio * 0.45).min(0.89);
                        Some((conf, hit))
                    } else {
                        None
                    }
                })
                .collect();

            scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));

            for (conf, hit) in scored.into_iter().take(4) {
                if conf >= min_confidence && seen.insert((hit.book, hit.chapter, hit.verse)) {
                    let bname = book_meta(hit.book).map(|b| b.english).unwrap_or("Book");
                    candidates.push(DetectionCandidate {
                        id: Uuid::new_v4().to_string(),
                        kind: CandidateTargetKind::Verse,
                        transcript_snippet: trimmed.chars().take(90).collect(),
                        book: hit.book,
                        chapter: hit.chapter,
                        verse: hit.verse,
                        end_verse: None,
                        song_id: None,
                        title: String::new(),
                        ref_label: format!("{bname} {}:{}", hit.chapter, hit.verse),
                        preview_text: hit.word,
                        confidence: conf,
                        match_kind: MatchKind::PhraseMatch,
                        detected_at_ms: now_ms,
                    });
                }
            }
        }
    }

    // Deduplicate & sort descending by confidence
    let mut best_by_ref: HashMap<(u8, u16, u16), DetectionCandidate> = HashMap::new();
    for c in candidates {
        let key = (c.book, c.chapter, c.verse);
        match best_by_ref.get(&key) {
            Some(prev) if prev.confidence >= c.confidence => {}
            _ => {
                best_by_ref.insert(key, c);
            }
        }
    }
    let mut final_list: Vec<DetectionCandidate> = best_by_ref.into_values().collect();
    final_list.sort_by(|a, b| {
        b.confidence
            .partial_cmp(&a.confidence)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    final_list
}

fn normalize_song_words(raw: &str, filter_stop_and_short: bool) -> Vec<String> {
    raw.split_whitespace()
        .map(|w| {
            w.chars()
                .filter(|&c| vv_core::is_indic_or_alnum(c))
                .collect::<String>()
                .to_lowercase()
        })
        .filter(|w| !w.is_empty())
        .filter(|w| {
            if !filter_stop_and_short {
                true
            } else {
                w.chars().count() >= 3
                    && !STOP_WORDS.contains(&w.as_str())
                    && !SONG_FILLER_WORDS.contains(&w.as_str())
            }
        })
        .collect()
}

fn clean_trigger_tail(raw: &str) -> String {
    let trimmed = raw
        .trim()
        .trim_matches(|c: char| matches!(c, '.' | ',' | '!' | '?' | '"' | '\'' | ';'))
        .trim();
    let without_num = LEADING_NUM_PREFIX_RE.replace(trimmed, "");
    let without_filler = TRAILING_FILLER_RE.replace(without_num.trim(), "");
    without_filler
        .trim()
        .trim_matches(|c: char| matches!(c, '.' | ',' | '!' | '?' | '"' | '\'' | ';'))
        .trim()
        .to_string()
}

fn opening_lyric_preview(song: &SongRecord) -> String {
    let slides = parse_song_slides_with_options(&song.lyrics, None, "", 0, true);
    let raw_first = slides
        .first()
        .map(|s| s.primary.as_str())
        .unwrap_or(&song.lyrics);
    let compact = raw_first
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .take(2)
        .collect::<Vec<_>>()
        .join(" / ");
    let fallback = if compact.is_empty() {
        strip_markup_for_search(&song.lyrics)
    } else {
        compact
    };
    fallback.chars().take(120).collect()
}

fn evaluate_song_candidate(
    song: &SongRecord,
    explicit_num: Option<&str>,
    triggered_phrase: Option<&str>,
    full_transcript: &str,
    fuzzy_matched_ids: &HashSet<i64>,
) -> Option<(f32, MatchKind)> {
    let usage_boost = (song.usagecount.clamp(0, 100) as f32) * 0.0001;

    // 1. Explicit song number match ("Song 45", "Hymn 12", "#45")
    if let Some(num) = explicit_num {
        let sub = song.subcat.trim().trim_start_matches('0');
        let target = num.trim_start_matches('0');
        if !song.subcat.trim().is_empty() && sub == target {
            return Some(((0.94 + usage_boost).min(0.95), MatchKind::SongTitleMatch));
        }
    }

    // 2. Spoken or direct song title match
    let phrase_ref = triggered_phrase.unwrap_or(full_transcript);
    let phrase_words = normalize_song_words(phrase_ref, false);
    let phrase_norm = phrase_words.join(" ");
    let is_triggered = triggered_phrase.is_some();

    let mut best_title_conf: Option<f32> = None;
    if !phrase_norm.is_empty() {
        for raw_title in [&song.name, &song.title2] {
            let title_words = normalize_song_words(raw_title, false);
            if title_words.is_empty() {
                continue;
            }
            let title_norm = title_words.join(" ");

            if title_norm == phrase_norm {
                let conf = if is_triggered { 0.95 } else { 0.93 };
                best_title_conf = Some(best_title_conf.unwrap_or(0.0).max(conf));
                continue;
            }

            if (title_norm.starts_with(&phrase_norm) && phrase_norm.chars().count() >= 4)
                || (phrase_norm.starts_with(&title_norm) && title_norm.chars().count() >= 4)
            {
                let conf = if is_triggered { 0.91 } else { 0.87 };
                best_title_conf = Some(best_title_conf.unwrap_or(0.0).max(conf));
                continue;
            }

            let title_overlap = title_words
                .iter()
                .filter(|tw| phrase_words.iter().any(|pw| pw == *tw))
                .count();
            let title_ratio = title_overlap as f32 / (title_words.len().max(1) as f32);

            if title_overlap == title_words.len()
                && (title_words.len() >= 2 || title_norm.chars().count() >= 5)
            {
                let conf = if is_triggered { 0.91 } else { 0.85 };
                best_title_conf = Some(best_title_conf.unwrap_or(0.0).max(conf));
            } else if is_triggered && title_overlap >= 2 && title_ratio >= 0.5 {
                let conf = (0.74 + title_ratio * 0.16).min(0.92);
                best_title_conf = Some(best_title_conf.unwrap_or(0.0).max(conf));
            }
        }
    }

    if best_title_conf.is_none() && fuzzy_matched_ids.contains(&song.id) {
        best_title_conf = Some(if is_triggered { 0.83 } else { 0.76 });
    }

    if let Some(conf) = best_title_conf {
        return Some(((conf + usage_boost).min(0.95), MatchKind::SongTitleMatch));
    }

    // 3. Signature lyric phrase match (SongLyricMatch, capped at 0.86, requiring >= 3 meaningful overlapping words)
    let query_words = normalize_song_words(full_transcript, true);
    if query_words.len() >= 3 {
        let query_set: HashSet<&str> = query_words.iter().map(String::as_str).collect();
        let l1 = strip_markup_for_search(&song.lyrics);
        let l2 = strip_markup_for_search(&song.lyrics2);
        let lyric_set: HashSet<String> = normalize_song_words(&format!("{l1} {l2}"), true)
            .into_iter()
            .collect();
        let overlap = query_set.iter().filter(|&&qw| lyric_set.contains(qw)).count();
        let ratio = overlap as f32 / (query_set.len().max(1) as f32);
        if overlap >= 3 && ratio >= 0.45 {
            let opening_bonus = {
                let opening: String = l1.to_lowercase().chars().take(120).collect();
                let hits = query_set.iter().filter(|&&qw| opening.contains(qw)).count();
                if hits >= 2 { 0.04 } else { 0.0 }
            };
            let conf = (0.48 + ratio * 0.34 + opening_bonus + usage_boost).min(0.86);
            return Some((conf, MatchKind::SongLyricMatch));
        }
    }

    None
}

/// Detects spoken song announcements (`"Let's sing Amazing Grace"`, `"Song 45"`, `"Hymn 12"`)
/// and sung opening lyric snippets against `songs_fts` and fuzzy title matching.
pub fn detect_songs_from_transcript(
    db: &LibraryDb,
    transcript: &str,
    min_confidence: f32,
) -> Vec<DetectionCandidate> {
    let trimmed = transcript.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }

    let explicit_num = SONG_NUM_TRIGGER_RE.captures(trimmed).and_then(|caps| {
        caps.get(1)
            .or_else(|| caps.get(2))
            .map(|m| m.as_str().to_string())
    });

    let triggered_phrase = SONG_TITLE_TRIGGER_RE
        .captures(trimmed)
        .and_then(|caps| caps.get(1))
        .map(|m| clean_trigger_tail(m.as_str()))
        .filter(|s| !s.is_empty());

    let mut pool: HashMap<i64, SongRecord> = HashMap::new();
    let mut collect_hits = |q: &str, limit: usize| {
        if let Ok(hits) = db.search_songs_for_recognition(q, limit) {
            for (song, _) in hits {
                pool.entry(song.id).or_insert(song);
            }
        }
    };

    if let Some(ref num) = explicit_num {
        collect_hits(num, 5);
    }
    if let Some(ref phrase) = triggered_phrase {
        collect_hits(phrase, 8);
    }
    collect_hits(trimmed, 8);

    // Fuzzy title matching via vv_core::suggest_close_titles for trigger phrases or short title calls
    let mut fuzzy_matched_ids: HashSet<i64> = HashSet::new();
    let fuzzy_probe = triggered_phrase
        .as_deref()
        .filter(|s| s.chars().count() >= 5)
        .or_else(|| {
            if trimmed.split_whitespace().count() <= 5 && trimmed.chars().count() >= 5 {
                Some(trimmed)
            } else {
                None
            }
        });
    if let Some(probe) = fuzzy_probe
        && let Ok(summaries) = db.list_songs(None, None, None, "title", 500)
    {
        let titles: Vec<String> = summaries.iter().map(|s| s.name.clone()).collect();
        let max_dist = if probe.chars().count() >= 8 { 3 } else { 2 };
        let close: HashSet<String> = suggest_close_titles(probe, &titles, max_dist)
            .into_iter()
            .map(str::to_string)
            .collect();
        if !close.is_empty() {
            for sum in summaries {
                if close.contains(&sum.name)
                    && let Ok(Some(full_song)) = db.get_song(sum.id)
                {
                    fuzzy_matched_ids.insert(full_song.id);
                    pool.entry(full_song.id).or_insert(full_song);
                }
            }
        }
    }

    let now_ms = Utc::now().timestamp_millis();
    let mut out: Vec<DetectionCandidate> = Vec::new();
    for song in pool.into_values() {
        if let Some((confidence, match_kind)) = evaluate_song_candidate(
            &song,
            explicit_num.as_deref(),
            triggered_phrase.as_deref(),
            trimmed,
            &fuzzy_matched_ids,
        ) && confidence >= min_confidence
        {
            let ref_label = if !song.subcat.trim().is_empty() {
                format!("Song #{} · {}", song.subcat.trim(), song.name)
            } else {
                song.name.clone()
            };
            out.push(DetectionCandidate {
                id: Uuid::new_v4().to_string(),
                kind: CandidateTargetKind::Song,
                transcript_snippet: trimmed.chars().take(90).collect(),
                book: 0,
                chapter: 0,
                verse: 0,
                end_verse: None,
                song_id: Some(song.id),
                title: song.name.clone(),
                ref_label,
                preview_text: opening_lyric_preview(&song),
                confidence,
                match_kind,
                detected_at_ms: now_ms,
            });
        }
    }

    out.sort_by(|a, b| {
        b.confidence
            .partial_cmp(&a.confidence)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    out
}

#[cfg(test)]
mod tests {
    use rusqlite::params;

    use super::*;

    #[test]
    fn detects_both_spoken_ref_and_phrase_quote() {
        let db = LibraryDb::open_in_memory().unwrap();
        let vid = db
            .upsert_bible_version("English KJV", "kjv.db", "Cabin", "PD", true, &[])
            .unwrap();
        db.with_conn(|conn| {
            conn.execute(
                "INSERT INTO bible_verses(version_id, book, chapter, verse, word) VALUES (?1, 43, 3, 16, ?2)",
                params![vid, "For God so loved the world, that he gave his only begotten Son"],
            )?;
            conn.execute(
                "INSERT INTO bible_verses(version_id, book, chapter, verse, word) VALUES (?1, 19, 23, 1, ?2)",
                params![vid, "The LORD is my shepherd; I shall not want."],
            )?;
            Ok(())
        })
        .unwrap();

        let ref_hits = detect_verses_from_transcript(&db, vid, "let us read john chapter 3 verse 16", 0.45);
        assert_eq!(ref_hits[0].book, 43);
        assert_eq!(ref_hits[0].chapter, 3);
        assert_eq!(ref_hits[0].verse, 16);
        assert_eq!(ref_hits[0].match_kind, MatchKind::SpokenReference);

        let phrase_hits = detect_verses_from_transcript(&db, vid, "for god so loved the world gave his only begotten", 0.45);
        assert!(!phrase_hits.is_empty());
        assert_eq!(phrase_hits[0].book, 43);
        assert_eq!(phrase_hits[0].verse, 16);
        assert_eq!(phrase_hits[0].match_kind, MatchKind::PhraseMatch);
    }

    fn seed_song(
        db: &LibraryDb,
        name: &str,
        title2: &str,
        subcat: &str,
        lyrics: &str,
    ) -> i64 {
        db.upsert_song(&SongRecord {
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
            usagecount: 0,
        })
        .unwrap()
    }

    #[test]
    fn detects_spoken_song_title_number_fuzzy_and_lyric_phrases() {
        let db = LibraryDb::open_in_memory().unwrap();
        let vid = db
            .upsert_bible_version("English KJV", "kjv.db", "Cabin", "PD", true, &[])
            .unwrap();
        db.with_conn(|conn| {
            conn.execute(
                "INSERT INTO bible_verses(version_id, book, chapter, verse, word) VALUES (?1, 43, 3, 16, ?2)",
                params![vid, "For God so loved the world, that he gave his only begotten Son"],
            )?;
            Ok(())
        })
        .unwrap();

        let id_grace = seed_song(
            &db,
            "Amazing Grace",
            "அதிசய கிருபை",
            "45",
            "[Verse 1]\nAmazing grace how sweet the sound\nThat saved a wretch like me\n\n[Chorus]\nI once was lost but now am found",
        );
        let id_corner = seed_song(
            &db,
            "Cornerstone",
            "",
            "12",
            "My hope is built on nothing less\nThan Jesus blood and righteousness",
        );

        // 1. Spoken song title announcement
        let title_hits = detect_songs_from_transcript(&db, "Let's sing Amazing Grace together", 0.45);
        assert!(!title_hits.is_empty());
        assert_eq!(title_hits[0].kind, CandidateTargetKind::Song);
        assert_eq!(title_hits[0].song_id, Some(id_grace));
        assert_eq!(title_hits[0].match_kind, MatchKind::SongTitleMatch);
        assert_eq!(title_hits[0].ref_label, "Song #45 · Amazing Grace");
        assert!(title_hits[0].confidence >= 0.90);
        assert!(title_hits[0].preview_text.contains("Amazing grace"));

        // 2. Song number announcement
        let num_hits = detect_songs_from_transcript(&db, "please turn to song number 45", 0.45);
        assert!(!num_hits.is_empty());
        assert_eq!(num_hits[0].song_id, Some(id_grace));
        assert_eq!(num_hits[0].match_kind, MatchKind::SongTitleMatch);

        // 3. Worship trigger + fuzzy title typo
        let fuzzy_hits = detect_songs_from_transcript(&db, "worship with Cornerston", 0.45);
        assert!(!fuzzy_hits.is_empty());
        assert_eq!(fuzzy_hits[0].song_id, Some(id_corner));
        assert_eq!(fuzzy_hits[0].match_kind, MatchKind::SongTitleMatch);

        // 4. Opening sung lyric phrase
        let lyric_hits = detect_songs_from_transcript(
            &db,
            "my hope is built on nothing less than jesus blood",
            0.45,
        );
        assert!(!lyric_hits.is_empty());
        assert_eq!(lyric_hits[0].song_id, Some(id_corner));
        assert_eq!(lyric_hits[0].match_kind, MatchKind::SongLyricMatch);
        assert!(lyric_hits[0].confidence <= 0.86);

        // 5. Bible verse reference must NOT produce spurious song candidates
        let bible_song_hits =
            detect_songs_from_transcript(&db, "let us read john chapter 3 verse 16", 0.45);
        assert!(bible_song_hits.is_empty());
        let bible_verse_hits =
            detect_verses_from_transcript(&db, vid, "let us read john chapter 3 verse 16", 0.45);
        assert_eq!(bible_verse_hits[0].book, 43);
        assert_eq!(bible_verse_hits[0].verse, 16);

        // 6. Tamil Bible phrase recognition preserves combining marks
        db.with_conn(|conn| {
            conn.execute(
                "INSERT INTO bible_verses(version_id, book, chapter, verse, word) VALUES (?1, 43, 3, 17, ?2)",
                params![vid, "தேவன் தம்முடைய ஒரேபேறான குமாரனை அன்புகூர்ந்தார்"],
            )?;
            Ok(())
        })
        .unwrap();
        let tamil_verse_hits = detect_verses_from_transcript(
            &db,
            vid,
            "தேவன் தம்முடைய குமாரனை அன்புகூர்ந்தார்",
            0.45,
        );
        assert!(!tamil_verse_hits.is_empty());
        assert_eq!(tamil_verse_hits[0].book, 43);
        assert_eq!(tamil_verse_hits[0].verse, 17);
        assert_eq!(tamil_verse_hits[0].match_kind, MatchKind::PhraseMatch);
    }
}
