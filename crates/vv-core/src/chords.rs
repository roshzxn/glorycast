use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};

const SHARP_SCALE: [&str; 12] = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_SCALE: [&str; 12] = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

static INLINE_CHORD_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"\[([^\]]+)\]").unwrap());
static CHORD_ROOT_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"^([A-G][b#]?)(.*)$").unwrap());
static SKIP_DIAGRAM_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)sus4|dim|m7").unwrap());

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChordSegment {
    pub chord: Option<String>,
    pub text: String,
}

fn note_index(note: &str) -> Option<usize> {
    SHARP_SCALE
        .iter()
        .position(|&n| n == note)
        .or_else(|| FLAT_SCALE.iter().position(|&n| n == note))
}

fn shift_root(root: &str, semitones: i8, force_flats: Option<bool>) -> String {
    let Some(idx) = note_index(root) else {
        return root.to_string();
    };
    let use_flats = force_flats.unwrap_or_else(|| root.contains('b'));
    let shifted = (idx as i32 + semitones as i32).rem_euclid(12) as usize;
    if use_flats {
        FLAT_SCALE[shifted].to_string()
    } else {
        SHARP_SCALE[shifted].to_string()
    }
}

pub fn transpose_chord(chord: &str, semitones: i8, force_flats: Option<bool>) -> String {
    if semitones.rem_euclid(12) == 0 {
        return chord.to_string();
    }
    if let Some((main, bass)) = chord.split_once('/') {
        let t_main = transpose_chord(main.trim(), semitones, force_flats);
        let t_bass = shift_root(bass.trim(), semitones, force_flats);
        return format!("{t_main}/{t_bass}");
    }
    let Some(caps) = CHORD_ROOT_RE.captures(chord.trim()) else {
        return chord.to_string();
    };
    let root = &caps[1];
    let suffix = &caps[2];
    format!("{}{}", shift_root(root, semitones, force_flats), suffix)
}

pub fn transpose_chord_text(chords_text: &str, semitones: i8, force_flats: Option<bool>) -> String {
    INLINE_CHORD_RE
        .replace_all(chords_text, |caps: &regex::Captures<'_>| {
            let transposed = transpose_chord(&caps[1], semitones, force_flats);
            format!("[{transposed}]")
        })
        .into_owned()
}

pub fn chord_to_nns(chord: &str, key_root: &str) -> String {
    let clean_key = key_root.trim_end_matches('m').trim();
    let Some(key_idx) = note_index(clean_key) else {
        return chord.to_string();
    };
    if let Some((main, bass)) = chord.split_once('/') {
        let n_main = chord_to_nns(main.trim(), clean_key);
        let n_bass = chord_to_nns(bass.trim(), clean_key);
        return format!("{n_main}/{n_bass}");
    }
    let Some(caps) = CHORD_ROOT_RE.captures(chord.trim()) else {
        return chord.to_string();
    };
    let Some(root_idx) = note_index(&caps[1]) else {
        return chord.to_string();
    };
    let interval = (root_idx + 12 - key_idx) % 12;
    let degree = match interval {
        0 => "1",
        1 => "b2",
        2 => "2",
        3 => "b3",
        4 => "3",
        5 => "4",
        6 => "#4",
        7 => "5",
        8 => "b6",
        9 => "6",
        10 => "b7",
        11 => "7",
        _ => "?",
    };
    format!("{degree}{}", &caps[2])
}

pub fn parse_chord_lines(chords_text: &str) -> Vec<Vec<ChordSegment>> {
    let normalized = chords_text
        .replace("<br>", "\n")
        .replace("<BR>", "\n")
        .replace("<slide>", "\n\n");
    normalized
        .lines()
        .map(|line| {
            let mut segments = Vec::new();
            let mut last = 0usize;
            let mut current_chord: Option<String> = None;
            for mat in INLINE_CHORD_RE.find_iter(line) {
                let text_before = &line[last..mat.start()];
                if !text_before.is_empty() || current_chord.is_some() {
                    segments.push(ChordSegment {
                        chord: current_chord.take(),
                        text: text_before.to_string(),
                    });
                }
                let inner = &line[mat.start() + 1..mat.end() - 1];
                current_chord = Some(inner.trim().to_string());
                last = mat.end();
            }
            let tail = &line[last..];
            if !tail.is_empty() || current_chord.is_some() || segments.is_empty() {
                segments.push(ChordSegment {
                    chord: current_chord.take(),
                    text: tail.to_string(),
                });
            }
            segments
        })
        .collect()
}

pub fn extract_unique_chords(chords_text: &str) -> Vec<String> {
    let mut seen = Vec::new();
    for caps in INLINE_CHORD_RE.captures_iter(chords_text) {
        let c = caps[1].trim().to_string();
        if !c.is_empty() && !seen.contains(&c) {
            seen.push(c);
        }
    }
    seen
}

pub fn chord_diagram_filename(chord: &str) -> Option<String> {
    if SKIP_DIAGRAM_RE.is_match(chord) {
        return None;
    }
    let s = chord.replace('#', "sharp").replace("sus", "").to_lowercase();
    if s.is_empty() {
        None
    } else {
        Some(format!("{s}.jpg"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transpose_round_trip_with_slash() {
        let up = transpose_chord("F#m7/C#", 2, None);
        assert_eq!(up, "G#m7/D#");
        let down = transpose_chord(&up, -2, None);
        assert_eq!(down, "F#m7/C#");
    }

    #[test]
    fn nns_conversion_key_c() {
        assert_eq!(chord_to_nns("Am", "C"), "6m");
        assert_eq!(chord_to_nns("G/B", "C"), "5/7");
    }

    #[test]
    fn inline_chord_parsing() {
        let parsed = parse_chord_lines("[Am]Hello [G]world<BR>[F]Amen");
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0][0].chord.as_deref(), Some("Am"));
        assert_eq!(parsed[0][0].text, "Hello ");
        assert_eq!(parsed[0][1].chord.as_deref(), Some("G"));
        assert_eq!(parsed[1][0].chord.as_deref(), Some("F"));
    }
}
