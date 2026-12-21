use once_cell::sync::Lazy;
use regex::Regex;
use thiserror::Error;

use crate::book_data::{BOOKS, BookMeta};
use crate::models::BibleRef;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum BibleRefError {
    #[error("Empty Bible reference")]
    Empty,
    #[error("Book not found matching '{0}'")]
    UnknownBook(String),
    #[error("Invalid chapter {chapter} for {book} (valid: 1..={max})")]
    InvalidChapter { book: &'static str, chapter: u16, max: usize },
    #[error("Invalid verse {verse} for {book} {chapter} (valid: 1..={max})")]
    InvalidVerse {
        book: &'static str,
        chapter: u16,
        verse: u16,
        max: u16,
    },
    #[error("Malformed chapter or verse number")]
    MalformedNumber,
}

#[derive(Debug, Clone)]
pub struct SpokenRefMatch {
    pub reference: BibleRef,
    pub matched_phrase: String,
    pub confidence: f32,
}

static WS_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"\s+").unwrap());

pub fn book_meta(book: u8) -> Option<&'static BookMeta> {
    if (1..=66).contains(&book) {
        Some(&BOOKS[(book - 1) as usize])
    } else {
        None
    }
}

pub fn chapters_in_book(book: u8) -> usize {
    book_meta(book).map(|b| b.chapter_verses.len()).unwrap_or(0)
}

pub fn verses_in_chapter(book: u8, chapter: u16) -> u16 {
    book_meta(book)
        .and_then(|b| {
            chapter
                .checked_sub(1)
                .and_then(|idx| b.chapter_verses.get(idx as usize))
                .copied()
        })
        .unwrap_or(0)
}

pub fn validate_ref(book: u8, chapter: u16, verse: u16) -> Result<(), BibleRefError> {
    let meta = book_meta(book).ok_or_else(|| BibleRefError::UnknownBook(book.to_string()))?;
    let max_ch = meta.chapter_verses.len();
    if chapter == 0 || (chapter as usize) > max_ch {
        return Err(BibleRefError::InvalidChapter {
            book: meta.english,
            chapter,
            max: max_ch,
        });
    }
    let max_v = meta.chapter_verses[(chapter - 1) as usize];
    if verse == 0 || verse > max_v {
        return Err(BibleRefError::InvalidVerse {
            book: meta.english,
            chapter,
            verse,
            max: max_v,
        });
    }
    Ok(())
}

fn normalize_ordinal_prefix(s: &str) -> String {
    let trimmed = WS_RE.replace_all(s.trim(), " ").to_lowercase();
    let mut parts: Vec<&str> = trimmed.split(' ').collect();
    if parts.len() >= 2 {
        let rep = match parts[0] {
            "i" | "1st" | "first" => Some("1"),
            "ii" | "2nd" | "second" => Some("2"),
            "iii" | "3rd" | "third" => Some("3"),
            _ => None,
        };
        if let Some(num) = rep {
            parts[0] = num;
        }
    }
    parts.join(" ")
}

fn find_book_number(candidate: &str, custom_booknames: Option<&[String]>) -> Option<u8> {
    let q = normalize_ordinal_prefix(candidate);
    if q.is_empty() {
        return None;
    }

    if let Some(names) = custom_booknames {
        for (i, n) in names.iter().enumerate().take(66) {
            if n.trim().to_lowercase() == q {
                return Some((i + 1) as u8);
            }
        }
        for (i, n) in names.iter().enumerate().take(66) {
            if n.trim().to_lowercase().starts_with(&q) {
                return Some((i + 1) as u8);
            }
        }
    }

    // Exact match on English, Tamil, or known aliases first
    for b in &BOOKS {
        if b.english.to_lowercase() == q || b.tamil.to_lowercase() == q || b.aliases.iter().any(|&a| a == q) {
            return Some(b.number);
        }
    }

    // Prefix match on English/Tamil names, then aliases
    for b in &BOOKS {
        if b.english.to_lowercase().starts_with(&q) || b.tamil.to_lowercase().starts_with(&q) {
            return Some(b.number);
        }
    }
    for b in &BOOKS {
        if b.aliases.iter().any(|&a| a.starts_with(&q)) {
            return Some(b.number);
        }
    }
    None
}

pub fn parse_bible_ref(input: &str, custom_booknames: Option<&[String]>) -> Result<BibleRef, BibleRefError> {
    let clean = normalize_ordinal_prefix(input);
    if clean.is_empty() {
        return Err(BibleRefError::Empty);
    }

    // Separate trailing chapter/verse segment from book name
    let tokens: Vec<&str> = clean.split(' ').collect();
    let num_start_idx = tokens
        .iter()
        .enumerate()
        .skip(if matches!(tokens.first().copied(), Some("1" | "2" | "3")) { 1 } else { 0 })
        .find(|(_, t)| t.chars().next().is_some_and(|c| c.is_ascii_digit()))
        .map(|(i, _)| i);

    let (book_str, tail_tokens): (String, &[&str]) = match num_start_idx {
        Some(idx) if idx > 0 => (tokens[..idx].join(" "), &tokens[idx..]),
        Some(_) => return Err(BibleRefError::UnknownBook(clean)),
        None => (clean.clone(), &[]),
    };

    let book = find_book_number(&book_str, custom_booknames)
        .ok_or(BibleRefError::UnknownBook(book_str))?;

    let mut chapter: u16 = 1;
    let mut verse: u16 = 1;
    let mut end_verse: Option<u16> = None;

    if !tail_tokens.is_empty() {
        let joined_tail = tail_tokens.join(" ");
        let normalized_tail = joined_tail.replace(':', " ").replace('–', "-");
        let tail_parts: Vec<&str> = normalized_tail.split_whitespace().collect();
        if let Some(ch_tok) = tail_parts.first() {
            chapter = ch_tok.parse::<u16>().map_err(|_| BibleRefError::MalformedNumber)?;
        }
        if let Some(v_tok) = tail_parts.get(1) {
            if let Some((start_s, end_s)) = v_tok.split_once('-') {
                verse = start_s.parse::<u16>().map_err(|_| BibleRefError::MalformedNumber)?;
                if !end_s.is_empty() {
                    end_verse = Some(end_s.parse::<u16>().map_err(|_| BibleRefError::MalformedNumber)?);
                }
            } else {
                verse = v_tok.parse::<u16>().map_err(|_| BibleRefError::MalformedNumber)?;
            }
        }
    }

    validate_ref(book, chapter, verse)?;
    if let Some(ev) = end_verse {
        validate_ref(book, chapter, ev)?;
    }

    Ok(BibleRef {
        book,
        chapter,
        verse,
        end_verse,
    })
}

fn spoken_word_to_num(tok: &str) -> Option<u16> {
    if let Ok(n) = tok.parse::<u16>() {
        return Some(n);
    }
    match tok {
        "one" | "onnu" | "ondru" | "onru" => Some(1),
        "two" | "rendu" | "irandu" => Some(2),
        "three" | "moonu" | "moonru" | "moondru" => Some(3),
        "four" | "naalu" | "naanku" | "nanku" => Some(4),
        "five" | "anju" | "aindhu" | "ainthu" => Some(5),
        "six" | "aaru" => Some(6),
        "seven" | "ezhu" | "elu" => Some(7),
        "eight" | "ettu" => Some(8),
        "nine" | "onbadhu" | "onbathu" => Some(9),
        "ten" | "paththu" | "pathu" => Some(10),
        "eleven" | "padhinondru" => Some(11),
        "twelve" | "pannirendu" => Some(12),
        "thirteen" | "padhimoonu" => Some(13),
        "fourteen" | "padhinalu" => Some(14),
        "fifteen" | "padhinaindhu" => Some(15),
        "sixteen" | "padhinaru" => Some(16),
        "seventeen" | "padhinezh" => Some(17),
        "eighteen" | "padhinettu" => Some(18),
        "nineteen" | "patthonbadhu" => Some(19),
        "twenty" | "irupadhu" | "irupathi" | "iruvathu" => Some(20),
        "thirty" | "muppadhu" | "muppathi" => Some(30),
        "forty" | "naarpadhu" | "narpathi" => Some(40),
        "fifty" | "aimbadhu" | "aimbathi" => Some(50),
        "sixty" | "arubadhu" => Some(60),
        "seventy" | "ezhubadhu" => Some(70),
        "eighty" | "enbadhu" => Some(80),
        "ninety" | "thonnooru" => Some(90),
        "hundred" | "nooru" => Some(100),
        _ => None,
    }
}

fn parse_spoken_number_stream(tokens: &[String], idx: &mut usize) -> Option<u16> {
    let start = *idx;
    if start >= tokens.len() {
        return None;
    }
    let first = spoken_word_to_num(&tokens[start])?;
    *idx += 1;
    // Combine compound tens + units e.g. "twenty three" -> 23 or "one hundred nineteen" -> 119
    if *idx < tokens.len() {
        if first >= 20 && first % 10 == 0 && first < 100 {
            if let Some(unit) = spoken_word_to_num(&tokens[*idx])
                && (1..=9).contains(&unit)
            {
                *idx += 1;
                return Some(first + unit);
            }
        } else if (1..=9).contains(&first) && tokens[*idx] == "hundred" {
            *idx += 1;
            let mut val = first * 100;
            if *idx < tokens.len() && tokens[*idx] == "and" {
                *idx += 1;
            }
            if let Some(rest) = parse_spoken_number_stream(tokens, idx) {
                val += rest;
            }
            return Some(val);
        }
    }
    Some(first)
}

pub fn extract_spoken_refs(transcript: &str) -> Vec<SpokenRefMatch> {
    let cleaned = transcript.replace([':', ',', '.', '-'], " ");
    let raw_tokens: Vec<String> = cleaned
        .split_whitespace()
        .map(|t| t.trim_matches(|c: char| !crate::is_indic_or_alnum(c)).to_lowercase())
        .filter(|t| !t.is_empty())
        .collect();

    let mut matches = Vec::new();
    let mut i = 0;
    while i < raw_tokens.len() {
        // Check 2-token and 1-token book names, handling first/second/third + book
        let mut matched_book: Option<(u8, usize)> = None;
        for span in [2usize, 1usize] {
            if i + span <= raw_tokens.len() {
                let candidate = raw_tokens[i..i + span].join(" ");
                let normalized = normalize_ordinal_prefix(&candidate);
                // Require at least 3 chars for spoken alias matches so random words ("a", "in", "so") don't trigger
                if normalized.chars().count() >= 3
                    && let Some(b) = BOOKS.iter().find_map(|meta| {
                        let eng = meta.english.to_lowercase();
                        let tam = meta.tamil.to_lowercase();
                        if eng == normalized || tam == normalized || meta.aliases.iter().any(|&a| a == normalized) {
                            Some(meta.number)
                        } else {
                            None
                        }
                    })
                {
                    matched_book = Some((b, i + span));
                    break;
                }
            }
        }

        if let Some((book, mut cur)) = matched_book {
            let mut had_explicit_markers = false;
            if cur < raw_tokens.len() && matches!(raw_tokens[cur].as_str(), "chapter" | "ch" | "adhigaram" | "adhikaram") {
                had_explicit_markers = true;
                cur += 1;
            }
            if let Some(chapter) = parse_spoken_number_stream(&raw_tokens, &mut cur) {
                if cur < raw_tokens.len()
                    && matches!(raw_tokens[cur].as_str(), "verse" | "verses" | "v" | "vasanam" | "and")
                {
                    if raw_tokens[cur] != "and" {
                        had_explicit_markers = true;
                    }
                    cur += 1;
                }
                let (verse, confidence) = if let Some(v) = parse_spoken_number_stream(&raw_tokens, &mut cur) {
                    (v, if had_explicit_markers { 0.96 } else { 0.90 })
                } else {
                    (1, if had_explicit_markers { 0.80 } else { 0.65 })
                };

                if validate_ref(book, chapter, verse).is_ok() {
                    matches.push(SpokenRefMatch {
                        reference: BibleRef {
                            book,
                            chapter,
                            verse,
                            end_verse: None,
                        },
                        matched_phrase: raw_tokens[i..cur.min(raw_tokens.len())].join(" "),
                        confidence,
                    });
                    i = cur;
                    continue;
                }
            }
        }
        i += 1;
    }
    matches
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_standard_and_numbered_refs() {
        let r1 = parse_bible_ref("John 3:16", None).unwrap();
        assert_eq!(r1, BibleRef { book: 43, chapter: 3, verse: 16, end_verse: None });

        let r2 = parse_bible_ref("1 John 4:8-10", None).unwrap();
        assert_eq!(r2, BibleRef { book: 62, chapter: 4, verse: 8, end_verse: Some(10) });

        let r3 = parse_bible_ref("yovan 3 16", None).unwrap();
        assert_eq!(r3.book, 43);
        assert_eq!(r3.chapter, 3);
        assert_eq!(r3.verse, 16);
    }

    #[test]
    fn extract_spoken_english_and_tamil_refs() {
        let hits = extract_spoken_refs("please turn with me to first corinthians chapter thirteen verse four today");
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].reference.book, 46);
        assert_eq!(hits[0].reference.chapter, 13);
        assert_eq!(hits[0].reference.verse, 4);
        assert!(hits[0].confidence > 0.9);

        let tamil_hits = extract_spoken_refs("sangitham irupathi moonru vasanam onnu");
        assert_eq!(tamil_hits.len(), 1);
        assert_eq!(tamil_hits[0].reference.book, 19);
        assert_eq!(tamil_hits[0].reference.chapter, 23);
        assert_eq!(tamil_hits[0].reference.verse, 1);

        let tamil_unicode = extract_spoken_refs("லூக்கா 2:11 மற்றும் ஆதியாகமம் 1 1");
        assert_eq!(tamil_unicode.len(), 2);
        assert_eq!(tamil_unicode[0].reference, BibleRef { book: 42, chapter: 2, verse: 11, end_verse: None });
        assert_eq!(tamil_unicode[1].reference, BibleRef { book: 1, chapter: 1, verse: 1, end_verse: None });
    }
}
