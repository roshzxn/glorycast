use once_cell::sync::Lazy;
use regex::Regex;

use crate::models::SongSlidePair;

static STANZA_PREFIX_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^(?:\d+[.)]\s*|-?[0-9]*\.?[0-9]+\s*)").unwrap());
static STANZA_HEADER_LINE_RE: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?i)^\[?\s*(?:verse|chorus|pre-?chorus|bridge|tag|outro|intro|stanza|pallavi|anupallavi|charanam|ending|interlude)\s*(?:\d+|[ivx]+)?\s*\]?\s*:?$")
        .unwrap()
});
static NUMBERED_LINE_START_RE: Lazy<Regex> =
    Lazy::new(|| Regex::new(r"^(\d+)[.)]\s+\S").unwrap());
static SLIDE_TAG_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)<slide>").unwrap());
static BR_TAG_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)<br\s*/?>").unwrap());
static HTML_TAG_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)<br\s*/?>|<slide>").unwrap());
static BLANK_LINE_SPLIT_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"\n[ \t]*\n+").unwrap());

fn normalize_newlines(raw: &str) -> String {
    let lf = raw.replace("\r\n", "\n").replace('\r', "\n");
    BR_TAG_RE.replace_all(&lf, "\n").into_owned()
}

fn normalize_stanza_label_text(raw_header: &str) -> String {
    let trimmed = raw_header
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(':')
        .trim()
        .trim_end_matches(']')
        .trim();
    let mut parts = Vec::new();
    for (idx, tok) in trimmed.split_whitespace().enumerate() {
        if tok.chars().all(|c| c.is_ascii_digit()) {
            parts.push(tok.to_string());
        } else if idx > 0
            && matches!(
                tok.to_ascii_lowercase().as_str(),
                "i" | "ii" | "iii" | "iv" | "v" | "vi" | "vii" | "viii" | "ix" | "x"
            )
        {
            parts.push(tok.to_ascii_uppercase());
        } else {
            let hyphenated: Vec<String> = tok
                .split('-')
                .map(|seg| {
                    let mut chars = seg.chars();
                    match chars.next() {
                        Some(first) => {
                            let mut s = first.to_uppercase().to_string();
                            s.push_str(&chars.as_str().to_lowercase());
                            s
                        }
                        None => String::new(),
                    }
                })
                .collect();
            parts.push(hyphenated.join("-"));
        }
    }
    parts.join(" ")
}

/// Extracts a normalized stanza section label (e.g., `"Verse 1"`, `"Chorus"`, `"Pallavi"`)
/// from a raw stanza block before header stripping removes it.
pub fn extract_stanza_label(raw: &str) -> Option<String> {
    let normalized = normalize_newlines(raw);
    let trimmed = normalized.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("null") {
        return None;
    }
    let first_line = trimmed.lines().map(str::trim).find(|l| !l.is_empty())?;
    if STANZA_HEADER_LINE_RE.is_match(first_line) {
        let label = normalize_stanza_label_text(first_line);
        if !label.is_empty() {
            return Some(label);
        }
    }
    if let Some(caps) = NUMBERED_LINE_START_RE.captures(first_line)
        && let Some(num) = caps.get(1)
    {
        return Some(format!("Verse {}", num.as_str()));
    }
    None
}

fn clean_slide(raw: &str, hide_stanza_num: bool) -> String {
    let normalized = normalize_newlines(raw);
    let trimmed = normalized.trim();
    if trimmed.eq_ignore_ascii_case("null") {
        return String::new();
    }
    if hide_stanza_num {
        let mut lines: Vec<&str> = trimmed.lines().map(str::trim).collect();
        while lines.len() > 1 && STANZA_HEADER_LINE_RE.is_match(lines[0]) {
            lines.remove(0);
        }
        let body = lines.join("\n");
        STANZA_PREFIX_RE.replace(body.trim(), "").trim().to_string()
    } else {
        trimmed.to_string()
    }
}

fn clean_slide_with_label(raw: &str, hide_stanza_num: bool) -> (String, Option<String>) {
    let label = extract_stanza_label(raw);
    let body = clean_slide(raw, hide_stanza_num);
    (body, label)
}

fn split_block_by_headers(block: &str) -> Vec<String> {
    let lines: Vec<&str> = block.lines().collect();
    if lines.len() <= 1 {
        return vec![block.to_string()];
    }
    let mut out = Vec::new();
    let mut curr: Vec<&str> = Vec::new();
    for line in lines {
        let trimmed = line.trim();
        let has_lyric_content = curr.iter().any(|l| {
            let t = l.trim();
            !t.is_empty() && !STANZA_HEADER_LINE_RE.is_match(t)
        });
        let is_boundary = STANZA_HEADER_LINE_RE.is_match(trimmed)
            || NUMBERED_LINE_START_RE.is_match(trimmed);
        if has_lyric_content && is_boundary {
            out.push(curr.join("\n"));
            curr.clear();
        }
        curr.push(line);
    }
    if !curr.is_empty() {
        out.push(curr.join("\n"));
    }
    out
}

fn split_raw_slides(raw: &str) -> Vec<String> {
    if SLIDE_TAG_RE.is_match(raw) {
        let mut parts: Vec<String> = SLIDE_TAG_RE.split(raw).map(|s| s.to_string()).collect();
        if parts.last().is_some_and(|s| s.trim().is_empty()) {
            parts.pop();
        }
        if parts.is_empty() && !raw.trim().is_empty() {
            parts.push(raw.to_string());
        }
        return parts;
    }

    let normalized = normalize_newlines(raw);
    if normalized.trim().is_empty() {
        return Vec::new();
    }

    let mut stanzas = Vec::new();
    for block in BLANK_LINE_SPLIT_RE.split(normalized.trim()) {
        if block.trim().is_empty() {
            continue;
        }
        for sub in split_block_by_headers(block) {
            if !sub.trim().is_empty() {
                stanzas.push(sub);
            }
        }
    }
    stanzas
}

pub fn chunk_lines(slide: &str, lines_per_slide: usize) -> Vec<String> {
    let lines: Vec<&str> = slide.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
    if lines_per_slide == 0 || lines.len() <= lines_per_slide {
        return vec![lines.join("\n")];
    }
    lines
        .chunks(lines_per_slide)
        .map(|group| group.join("\n"))
        .collect()
}

/// Result of slicing a single song stanza slide for OBS line-limited broadcast presentation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ObsSongSlice {
    pub obs_primary: String,
    pub obs_secondary: Option<String>,
    pub obs_sub_index: usize,
    pub obs_sub_count: usize,
}

/// Slices a stanza slide into sub-pages (`song_max_lines`, e.g., 2 lines) for OBS overlay
/// while leaving Stageview/Projector stanza text untouched.
pub fn compute_obs_song_slice(
    primary: &str,
    secondary: Option<&str>,
    is_title_slide: bool,
    song_max_lines: u8,
    song_show_secondary: bool,
    requested_sub_index: usize,
) -> ObsSongSlice {
    if is_title_slide {
        return ObsSongSlice {
            obs_primary: primary.trim().to_string(),
            obs_secondary: secondary
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string),
            obs_sub_index: 0,
            obs_sub_count: 1,
        };
    }

    let clean_p = clean_slide(primary, true);
    let clean_p = if clean_p.is_empty() {
        primary.trim().to_string()
    } else {
        clean_p
    };
    let clean_s = secondary
        .map(|s| {
            let cleaned = clean_slide(s, true);
            if cleaned.is_empty() {
                s.trim().to_string()
            } else {
                cleaned
            }
        })
        .filter(|s| s.chars().count() >= 2);

    let max_lines = song_max_lines as usize;
    if max_lines == 0 {
        return ObsSongSlice {
            obs_primary: clean_p,
            obs_secondary: clean_s,
            obs_sub_index: 0,
            obs_sub_count: 1,
        };
    }

    let has_bilingual = song_show_secondary && clean_s.is_some();
    let per_lang_lines = if has_bilingual && max_lines >= 2 {
        (max_lines / 2).max(1)
    } else {
        max_lines
    };

    let p_chunks = chunk_lines(&clean_p, per_lang_lines);
    let s_chunks = clean_s
        .as_deref()
        .map(|s| chunk_lines(s, per_lang_lines))
        .unwrap_or_default();

    let sub_count = if has_bilingual {
        p_chunks.len().max(s_chunks.len()).max(1)
    } else {
        p_chunks.len().max(1)
    };
    let clamped = requested_sub_index.min(sub_count - 1);
    let obs_primary = p_chunks.get(clamped).cloned().unwrap_or_default();
    let obs_secondary = s_chunks.get(clamped).cloned().filter(|s| !s.is_empty());

    ObsSongSlice {
        obs_primary,
        obs_secondary,
        obs_sub_index: clamped,
        obs_sub_count: sub_count,
    }
}

/// Metadata used to build an optional Slide 0 Title Intro card before stanza slides.
#[derive(Debug, Clone, Default)]
pub struct SongTitleIntroMeta {
    pub title: String,
    pub title2: Option<String>,
    pub key: Option<String>,
    pub author: Option<String>,
    pub copyright: Option<String>,
}

/// Parses primary & secondary song lyrics into displayable slide pairs, applying
/// stanza-level `slideseq` reordering prior to N-line chunking and optionally
/// prepending a dedicated Title Intro card at index 0.
pub fn parse_song_slides_full(
    raw_primary: &str,
    raw_secondary: Option<&str>,
    slide_seq: &str,
    lines_per_slide: usize,
    hide_stanza_num: bool,
    title_intro: Option<&SongTitleIntroMeta>,
) -> Vec<SongSlidePair> {
    let p_raw = split_raw_slides(raw_primary);
    let s_raw = raw_secondary.map(split_raw_slides).unwrap_or_default();

    let count = p_raw.len().max(s_raw.len());
    let mut stanzas: Vec<(String, Option<String>, Option<String>)> = Vec::with_capacity(count);
    for idx in 0..count {
        let (p, p_label) = p_raw
            .get(idx)
            .map(|s| clean_slide_with_label(s, hide_stanza_num))
            .unwrap_or_default();
        let (s_clean, s_label) = s_raw
            .get(idx)
            .map(|x| clean_slide_with_label(x, hide_stanza_num))
            .unwrap_or_default();
        let s = Some(s_clean).filter(|x| !x.is_empty() && x.chars().count() >= 2);
        let label = p_label.or(s_label);
        if !p.is_empty() || s.is_some() {
            stanzas.push((p, s, label));
        }
    }

    // Reorder at the stanza level before N-line chunking so Chorus repeats work in 1-4 line modes
    let ordered_stanzas: Vec<(String, Option<String>, Option<String>)> = if !slide_seq.trim().is_empty() {
        let mut out = Vec::new();
        for tok in slide_seq.split(|c: char| !c.is_ascii_digit()).filter(|t| !t.is_empty()) {
            if let Ok(one_based) = tok.parse::<usize>()
                && let Some(item) = stanzas.get(one_based.saturating_sub(1))
            {
                out.push(item.clone());
            }
        }
        if out.is_empty() { stanzas } else { out }
    } else {
        stanzas
    };

    let mut slides: Vec<(String, Option<String>, Option<String>, bool)> = Vec::new();
    for (p, s, label) in ordered_stanzas {
        if lines_per_slide > 0 {
            let p_chunks = chunk_lines(&p, lines_per_slide);
            let s_chunks = s
                .as_deref()
                .map(|v| chunk_lines(v, lines_per_slide))
                .unwrap_or_default();
            let sub_count = p_chunks.len().max(s_chunks.len()).max(1);
            for sub in 0..sub_count {
                let p_part = p_chunks.get(sub).cloned().unwrap_or_default();
                let s_part = s_chunks.get(sub).cloned().filter(|x| !x.is_empty());
                if !p_part.is_empty() || s_part.is_some() {
                    slides.push((p_part, s_part, label.clone(), false));
                }
            }
        } else {
            slides.push((p, s, label, false));
        }
    }

    if !slides.is_empty()
        && let Some(meta) = title_intro
    {
        let title = meta.title.trim();
        if !title.is_empty() {
            let title2 = meta
                .title2
                .as_deref()
                .map(str::trim)
                .filter(|t| !t.is_empty())
                .map(str::to_string);
            slides.insert(
                0,
                (
                    title.to_string(),
                    title2,
                    Some("Title".to_string()),
                    true,
                ),
            );
        }
    }

    slides
        .into_iter()
        .enumerate()
        .map(|(index, (primary, secondary, stanza_label, is_title_slide))| SongSlidePair {
            index,
            primary,
            secondary,
            stanza_label,
            is_title_slide,
        })
        .collect()
}

/// Parses primary & secondary song lyrics into displayable slide pairs,
/// splitting stanza-wise (or N lines per stanza when `lines_per_slide > 0`).
pub fn parse_song_slides_with_options(
    raw_primary: &str,
    raw_secondary: Option<&str>,
    slide_seq: &str,
    lines_per_slide: usize,
    hide_stanza_num: bool,
) -> Vec<SongSlidePair> {
    parse_song_slides_full(
        raw_primary,
        raw_secondary,
        slide_seq,
        lines_per_slide,
        hide_stanza_num,
        None,
    )
}

pub fn parse_song_slides(
    raw_primary: &str,
    raw_secondary: Option<&str>,
    slide_seq: &str,
    two_lines: bool,
    hide_stanza_num: bool,
) -> Vec<SongSlidePair> {
    parse_song_slides_with_options(
        raw_primary,
        raw_secondary,
        slide_seq,
        if two_lines { 2 } else { 0 },
        hide_stanza_num,
    )
}

pub fn strip_markup_for_search(raw: &str) -> String {
    let cleaned = HTML_TAG_RE.replace_all(raw, " ");
    cleaned.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn levenshtein(a: &str, b: &str) -> usize {
    let av: Vec<char> = a.chars().collect();
    let bv: Vec<char> = b.chars().collect();
    let mut prev: Vec<usize> = (0..=bv.len()).collect();
    let mut curr = vec![0usize; bv.len() + 1];
    for (i, ac) in av.iter().enumerate() {
        curr[0] = i + 1;
        for (j, bc) in bv.iter().enumerate() {
            let cost = usize::from(ac != bc);
            curr[j + 1] = (prev[j + 1] + 1).min(curr[j] + 1).min(prev[j] + cost);
        }
        std::mem::swap(&mut prev, &mut curr);
    }
    prev[bv.len()]
}

pub fn suggest_close_titles<'a>(query: &str, titles: &'a [String], max_dist: usize) -> Vec<&'a str> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Vec::new();
    }
    let q_chars = q.chars().count();
    let mut out = Vec::new();
    for title in titles {
        let t_low = title.to_lowercase();
        let prefix: String = t_low.chars().take(q_chars + 1).collect();
        if levenshtein(&q, &prefix) < max_dist {
            out.push(title.as_str());
        }
    }
    out
}

pub fn tamil_to_tanglish(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    let chars: Vec<char> = input.chars().collect();
    let mut i = 0;

    while i < chars.len() {
        let ch = chars[i];
        let next = chars.get(i + 1).copied();
        let next2 = chars.get(i + 2).copied();

        // Special ligature ஸ்ரீ
        if ch == 'ஸ' && next == Some('்') && next2 == Some('ர') && chars.get(i + 3) == Some(&'ீ') {
            out.push_str("sri");
            i += 4;
            continue;
        }
        // Special ligature க்ஷ
        if ch == 'க' && next == Some('்') && next2 == Some('ஷ') {
            out.push_str("ksh");
            if !matches!(
                chars.get(i + 3).copied(),
                Some('்' | 'ா' | 'ி' | 'ீ' | 'ு' | 'ൂ' | 'ெ' | 'ே' | 'ை' | 'ொ' | 'ோ' | 'ௌ')
            ) {
                out.push('a');
            }
            i += 3;
            continue;
        }

        // Common doubled/nasalized Tamil consonant clusters
        if next == Some('்') {
            let cluster = match (ch, next2) {
                ('ச', Some('ச')) => Some("chch"),
                ('ஞ', Some('ச')) => Some("nj"),
                ('ங', Some('க')) => Some("ng"),
                ('ண', Some('ட')) => Some("nd"),
                ('ந', Some('த')) => Some("nth"),
                ('ம', Some('ப')) => Some("mb"),
                ('ற', Some('ற')) => Some("ttr"),
                ('ன', Some('ற')) => Some("ndr"),
                ('ட', Some('ட')) => Some("tt"),
                ('ப', Some('ப')) => Some("pp"),
                ('த', Some('த')) => Some("thth"),
                ('க', Some('க')) => Some("kk"),
                _ => None,
            };
            if let Some(rep) = cluster {
                out.push_str(rep);
                let after = chars.get(i + 3).copied();
                if !matches!(
                    after,
                    Some('்' | 'ா' | 'ி' | 'ீ' | 'ு' | 'ூ' | 'ெ' | 'ே' | 'ை' | 'ொ' | 'ோ' | 'ௌ')
                ) {
                    out.push('a');
                }
                i += 3;
                continue;
            }
        }

        let mapped_cons = match ch {
            'க' => Some("k"),
            'ங' => Some("ng"),
            'ச' => Some("s"),
            'ஞ' => Some("nj"),
            'ட' => Some("d"),
            'ண' => Some("n"),
            'த' => Some("th"),
            'ந' => Some("n"),
            'ப' => Some("p"),
            'ம' => Some("m"),
            'ய' => Some("y"),
            'ர' => Some("r"),
            'ல' => Some("l"),
            'வ' => Some("v"),
            'ழ' => Some("zh"),
            'ள' => Some("l"),
            'ற' => Some("r"),
            'ன' => Some("n"),
            'ஜ' => Some("j"),
            'ஷ' => Some("sh"),
            'ஸ' => Some("s"),
            'ஹ' => Some("h"),
            _ => None,
        };

        if let Some(cons) = mapped_cons {
            out.push_str(cons);
            if !matches!(
                next,
                Some('்' | 'ா' | 'ி' | 'ீ' | 'ு' | 'ூ' | 'ெ' | 'ே' | 'ை' | 'ொ' | 'ோ' | 'ௌ')
            ) {
                out.push('a');
            }
            i += 1;
            continue;
        }

        let vowel = match ch {
            'அ' => "a",
            'ஆ' | 'ா' => "aa",
            'இ' | 'ி' => "i",
            'ஈ' | 'ீ' => "ee",
            'உ' | 'ு' => "u",
            'ஊ' | 'ூ' => "oo",
            'எ' | 'ெ' => "e",
            'ஏ' | 'ே' => "ae",
            'ஐ' | 'ை' => "ai",
            'ஒ' | 'ொ' => "o",
            'ஓ' | 'ோ' => "oo",
            'ஔ' | 'ௌ' => "au",
            '்' => "",
            'ஃ' => "kh",
            other => {
                out.push(other);
                i += 1;
                continue;
            }
        };
        out.push_str(vowel);
        i += 1;
    }
    out
}

pub fn transliterate_to_latin(input: &str) -> String {
    if input.chars().any(|c| ('\u{0B80}'..='\u{0BFF}').contains(&c)) {
        tamil_to_tanglish(input)
    } else {
        malayalam_to_manglish(input)
    }
}

pub fn malayalam_to_manglish(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    let chars: Vec<char> = input.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let ch = chars[i];
        let next = chars.get(i + 1).copied();
        let mapped_consonant = match ch {
            'ക' => Some("k"),
            'ഖ' => Some("kh"),
            'ഗ' => Some("g"),
            'ഘ' => Some("gh"),
            'ങ' => Some("ng"),
            'ച' => Some("ch"),
            'ഛ' => Some("chh"),
            'ജ' => Some("j"),
            'ഞ' => Some("nj"),
            'ട' => Some("t"),
            'ഡ' => Some("d"),
            'ണ' => Some("n"),
            'ത' => Some("th"),
            'ദ' => Some("d"),
            'ധ' => Some("dh"),
            'ന' => Some("n"),
            'പ' => Some("p"),
            'ഫ' => Some("f"),
            'ബ' => Some("b"),
            'ഭ' => Some("bh"),
            'മ' => Some("m"),
            'യ' => Some("y"),
            'ര' => Some("r"),
            'ല' => Some("l"),
            'വ' => Some("v"),
            'ശ' => Some("sh"),
            'ഷ' => Some("sh"),
            'സ' => Some("s"),
            'ഹ' => Some("h"),
            'ള' => Some("l"),
            'ഴ' => Some("zh"),
            'റ' => Some("r"),
            _ => None,
        };
        if let Some(cons) = mapped_consonant {
            out.push_str(cons);
            if matches!(next, Some('്' | 'ാ' | 'ി' | 'ീ' | 'ു' | 'ൂ' | 'െ' | 'േ' | 'ൈ' | 'ൊ' | 'ോ' | 'ൗ')) {
                // vowel sign or virama follows
            } else {
                out.push('a');
            }
            i += 1;
            continue;
        }
        let s = match ch {
            'അ' => "a",
            'ആ' | 'ാ' => "aa",
            'ഇ' | 'ി' => "i",
            'ഈ' | 'ീ' => "ee",
            'ഉ' | 'ു' => "u",
            'ഊ' | 'ൂ' => "oo",
            'എ' | 'െ' => "e",
            'ഏ' | 'േ' => "e",
            'ഐ' | 'ൈ' => "ai",
            'ഒ' | 'ൊ' => "o",
            'ഓ' | 'ോ' => "o",
            'ഔ' | 'ൗ' => "au",
            '്' => "",
            'ം' => "m",
            'ൻ' => "n",
            'ൽ' => "l",
            'ർ' => "r",
            'ൾ' => "l",
            'ൺ' => "n",
            other => {
                out.push(other);
                i += 1;
                continue;
            }
        };
        out.push_str(s);
        i += 1;
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_slides_and_two_line_split() {
        let raw1 = "1. Line one<BR>Line two<BR>Line three<BR>Line four<slide>Line five<slide>";
        let slides = parse_song_slides(raw1, Some("<slide><slide>"), "", true, true);
        assert_eq!(slides.len(), 3);
        assert_eq!(slides[0].primary, "Line one\nLine two");
        assert!(slides[0].secondary.is_none());
        assert_eq!(slides[1].primary, "Line three\nLine four");
        assert_eq!(slides[2].primary, "Line five");
    }

    #[test]
    fn fuzzy_title_match() {
        let titles = vec!["Yeshuve".to_string(), "Amazing Grace".to_string()];
        assert_eq!(suggest_close_titles("yeshu", &titles, 3), vec!["Yeshuve"]);
    }

    #[test]
    fn auto_splits_blank_lines_and_section_headers_stanza_wise() {
        let raw_blank = "Stanza one line 1\nStanza one line 2\n\nStanza two line 1\nStanza two line 2\n\n\nChorus line 1";
        let slides = parse_song_slides_with_options(raw_blank, None, "", 0, false);
        assert_eq!(slides.len(), 3);
        assert_eq!(slides[0].primary, "Stanza one line 1\nStanza one line 2");
        assert_eq!(slides[1].primary, "Stanza two line 1\nStanza two line 2");
        assert_eq!(slides[2].primary, "Chorus line 1");

        let raw_headers = "[Verse 1]\nLine A\nLine B\n[Chorus]\nLine C\nLine D\nLine E";
        let hidden = parse_song_slides_with_options(raw_headers, None, "", 0, true);
        assert_eq!(hidden.len(), 2);
        assert_eq!(hidden[0].primary, "Line A\nLine B");
        assert_eq!(hidden[1].primary, "Line C\nLine D\nLine E");

        let kept = parse_song_slides_with_options(raw_headers, None, "", 0, false);
        assert_eq!(kept.len(), 2);
        assert_eq!(kept[0].primary, "[Verse 1]\nLine A\nLine B");
        assert_eq!(kept[1].primary, "[Chorus]\nLine C\nLine D\nLine E");
    }

    #[test]
    fn chunks_arbitrary_lines_per_slide_within_stanzas() {
        let raw = "A1\nA2\nA3\n\nB1\nB2\nB3\nB4";
        let slides = parse_song_slides_with_options(raw, None, "", 3, true);
        assert_eq!(slides.len(), 3);
        assert_eq!(slides[0].primary, "A1\nA2\nA3");
        assert_eq!(slides[1].primary, "B1\nB2\nB3");
        assert_eq!(slides[2].primary, "B4");
    }

    #[test]
    fn preserves_stanza_labels_and_reorders_slideseq_before_chunking() {
        let raw = "[Verse 1]\nV1 L1\nV1 L2\nV1 L3\nV1 L4\n\nChorus:\nCh L1\nCh L2\nCh L3\n\nCharanam 2\nC2 L1\nC2 L2";
        // slideseq repeats Chorus (2) after Verse 1 (1) and Charanam 2 (3), with 2-line chunking
        let slides = parse_song_slides_with_options(raw, None, "1,2,3,2", 2, true);
        assert_eq!(slides.len(), 7);
        assert_eq!(slides[0].stanza_label.as_deref(), Some("Verse 1"));
        assert_eq!(slides[0].primary, "V1 L1\nV1 L2");
        assert_eq!(slides[1].stanza_label.as_deref(), Some("Verse 1"));
        assert_eq!(slides[1].primary, "V1 L3\nV1 L4");
        assert_eq!(slides[2].stanza_label.as_deref(), Some("Chorus"));
        assert_eq!(slides[2].primary, "Ch L1\nCh L2");
        assert_eq!(slides[3].stanza_label.as_deref(), Some("Chorus"));
        assert_eq!(slides[3].primary, "Ch L3");
        assert_eq!(slides[4].stanza_label.as_deref(), Some("Charanam 2"));
        assert_eq!(slides[4].primary, "C2 L1\nC2 L2");
        assert_eq!(slides[5].stanza_label.as_deref(), Some("Chorus"));
        assert_eq!(slides[5].primary, "Ch L1\nCh L2");
        assert_eq!(slides[6].stanza_label.as_deref(), Some("Chorus"));
        assert_eq!(slides[6].primary, "Ch L3");
    }

    #[test]
    fn transliterates_tamil_to_tanglish() {
        let res = tamil_to_tanglish("என் இயேசுவே");
        assert_eq!(res, "en iyaesuvae");
        assert_eq!(transliterate_to_latin("சந்தோஷம்"), "santhoosham");
        assert_eq!(transliterate_to_latin("യേശു"), "yeshu");
    }

    #[test]
    fn prepends_title_intro_slide_when_enabled() {
        let raw = "1. Line A\nLine B\n\nPallavi:\nLine C";
        let meta = SongTitleIntroMeta {
            title: "Amazing Grace".to_string(),
            title2: Some("அதிசய கிருபை".to_string()),
            key: Some("G".to_string()),
            author: Some("John Newton".to_string()),
            copyright: Some("Public Domain".to_string()),
        };
        let slides = parse_song_slides_full(raw, None, "", 0, true, Some(&meta));
        assert_eq!(slides.len(), 3);
        assert!(slides[0].is_title_slide);
        assert_eq!(slides[0].index, 0);
        assert_eq!(slides[0].primary, "Amazing Grace");
        assert_eq!(slides[0].secondary.as_deref(), Some("அதிசய கிருபை"));
        assert_eq!(slides[0].stanza_label.as_deref(), Some("Title"));
        assert!(!slides[1].is_title_slide);
        assert_eq!(slides[1].index, 1);
        assert_eq!(slides[1].stanza_label.as_deref(), Some("Verse 1"));
        assert_eq!(slides[2].index, 2);
        assert_eq!(slides[2].stanza_label.as_deref(), Some("Pallavi"));
    }

    #[test]
    fn obs_song_slice_splits_six_line_stanza_into_two_line_chunks() {
        let stanza = "[Chorus]\nLine 1\nLine 2\nLine 3\nLine 4\nLine 5";
        let s0 = compute_obs_song_slice(stanza, Some("Sec 1\nSec 2"), false, 2, false, 0);
        assert_eq!(s0.obs_sub_count, 3);
        assert_eq!(s0.obs_sub_index, 0);
        assert_eq!(s0.obs_primary, "Line 1\nLine 2");

        let s1 = compute_obs_song_slice(stanza, None, false, 2, false, 1);
        assert_eq!(s1.obs_sub_index, 1);
        assert_eq!(s1.obs_primary, "Line 3\nLine 4");

        let s2 = compute_obs_song_slice(stanza, None, false, 2, false, 99);
        assert_eq!(s2.obs_sub_index, 2);
        assert_eq!(s2.obs_primary, "Line 5");

        // Bilingual mode when secondary explicitly enabled keeps 1 primary + 1 secondary = 2 lines
        let bi = compute_obs_song_slice(
            "Line 1\nLine 2",
            Some("Trans 1\nTrans 2"),
            false,
            2,
            true,
            1,
        );
        assert_eq!(bi.obs_sub_count, 2);
        assert_eq!(bi.obs_primary, "Line 2");
        assert_eq!(bi.obs_secondary.as_deref(), Some("Trans 2"));

        // Title slide stays unsplit
        let ti = compute_obs_song_slice("Amazing Grace", Some("Sub"), true, 2, false, 3);
        assert_eq!(ti.obs_sub_count, 1);
        assert_eq!(ti.obs_sub_index, 0);
        assert_eq!(ti.obs_primary, "Amazing Grace");
    }
}
