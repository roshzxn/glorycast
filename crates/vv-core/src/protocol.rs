use serde::{Deserialize, Serialize};

use crate::models::{
    MediaKind, ObsSettings, ScheduleItem, ScreenSettings, StageMonitorSettings, ThemePreset,
};

fn d_true_proto() -> bool {
    true
}
fn d_one_proto() -> usize {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum PresentationMode {
    Blank,
    Logo {
        asset_url: String,
    },
    Verse {
        book: u8,
        chapter: u16,
        verse: u16,
        ref_text: String,
        primary: String,
        secondary: Option<String>,
        primary_next: Option<String>,
        secondary_next: Option<String>,
        primary_font: String,
        secondary_font: Option<String>,
        copyright: String,
        primary_rtl: bool,
        secondary_rtl: bool,
    },
    Lyrics {
        song_id: i64,
        title: String,
        slide_idx: usize,
        total_slides: usize,
        primary: String,
        secondary: Option<String>,
        primary_next: Option<String>,
        secondary_next: Option<String>,
        primary_font: String,
        secondary_font: Option<String>,
        copyright: String,
        #[serde(default)]
        show_title_header: bool,
        #[serde(default)]
        show_slide_counter: bool,
        #[serde(default)]
        stanza_label: Option<String>,
        #[serde(default)]
        is_title_slide: bool,
        #[serde(default = "d_true_proto")]
        show_copyright_footer: bool,
        #[serde(default)]
        obs_primary: String,
        #[serde(default)]
        obs_secondary: Option<String>,
        #[serde(default)]
        obs_sub_index: usize,
        #[serde(default = "d_one_proto")]
        obs_sub_count: usize,
    },
    Media {
        kind: MediaKind,
        asset_url: String,
        fit_contain: bool,
        paused: bool,
        muted: bool,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PresentationState {
    pub is_live: bool,
    pub theme_only: bool,
    pub mode: PresentationMode,
    pub theme: ThemePreset,
    pub background_url: Option<String>,
    pub is_video_background: bool,
    pub shaded_background: bool,
    pub layer_color: String,
    pub text1_color: String,
    pub text2_color: String,
    pub enable_transition: bool,
    pub show_date: bool,
    pub show_vv_logo: bool,
    pub show_custom_logo: bool,
    pub logo_line1: String,
    pub logo_line2: String,
    pub revision: u64,
}

impl Default for PresentationState {
    fn default() -> Self {
        Self {
            is_live: false,
            theme_only: false,
            mode: PresentationMode::Blank,
            theme: ThemePreset::default(),
            background_url: None,
            is_video_background: false,
            shaded_background: false,
            layer_color: "#000000".to_string(),
            text1_color: "#FFFFFF".to_string(),
            text2_color: "#FFFFFF".to_string(),
            enable_transition: true,
            show_date: false,
            show_vv_logo: false,
            show_custom_logo: false,
            logo_line1: "GloryCast".to_string(),
            logo_line2: String::new(),
            revision: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuxState {
    pub is_live: bool,
    pub asset_url: Option<String>,
    pub kind: Option<MediaKind>,
    pub fit_contain: bool,
    pub paused: bool,
    pub muted: bool,
    pub caption: Option<String>,
    pub revision: u64,
}

impl Default for AuxState {
    fn default() -> Self {
        Self {
            is_live: false,
            asset_url: None,
            kind: None,
            fit_contain: true,
            paused: false,
            muted: true,
            caption: None,
            revision: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StageState {
    pub alert_message: String,
    pub show_time: bool,
    pub green_screen: bool,
    pub live_chord_title: Option<String>,
    pub live_chord_key: Option<String>,
    pub live_chord_text: Option<String>,
    pub transpose_steps: i8,
    #[serde(default)]
    pub settings: StageMonitorSettings,
}

impl Default for StageState {
    fn default() -> Self {
        let settings = StageMonitorSettings::default();
        Self {
            alert_message: String::new(),
            show_time: settings.show_time,
            green_screen: settings.green_screen,
            live_chord_title: None,
            live_chord_key: None,
            live_chord_text: None,
            transpose_steps: 0,
            settings,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum CandidateTargetKind {
    #[default]
    Verse,
    Song,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MatchKind {
    SpokenReference,
    PhraseMatch,
    SongTitleMatch,
    SongLyricMatch,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetectionCandidate {
    pub id: String,
    #[serde(default)]
    pub kind: CandidateTargetKind,
    pub transcript_snippet: String,
    #[serde(default)]
    pub book: u8,
    #[serde(default)]
    pub chapter: u16,
    #[serde(default)]
    pub verse: u16,
    #[serde(default)]
    pub end_verse: Option<u16>,
    #[serde(default)]
    pub song_id: Option<i64>,
    #[serde(default)]
    pub title: String,
    pub ref_label: String,
    pub preview_text: String,
    pub confidence: f32,
    pub match_kind: MatchKind,
    pub detected_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VoiceStatus {
    pub listening: bool,
    pub device_name: Option<String>,
    pub provider: String,
    pub level_rms: f32,
    pub last_transcript: String,
    pub candidates: Vec<DetectionCandidate>,
}

impl Default for VoiceStatus {
    fn default() -> Self {
        Self {
            listening: false,
            device_name: None,
            provider: "transcript_only".to_string(),
            level_rms: 0.0,
            last_transcript: String::new(),
            candidates: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveSnapshot {
    pub presentation: PresentationState,
    pub aux: AuxState,
    pub stage: StageState,
    pub obs: ObsSettings,
    pub voice: VoiceStatus,
    #[serde(default)]
    pub screens: ScreenSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
pub enum WsClientCommand {
    NextSlide,
    PrevSlide,
    BlankToggle,
    LogoPresent,
    ThemeOnlyToggle,
    ClosePresentation,
    PresentVerse { book: u8, chapter: u16, verse: u16 },
    PresentSongSlide { song_id: i64, slide_idx: usize },
    SelectSongSubSlide { sub_index: usize },
    NextStanza,
    PrevStanza,
    AuxMedia { asset_url: Option<String>, kind: Option<MediaKind>, fit_contain: bool, caption: Option<String> },
    AuxControl { command: AuxControlCmd },
    CloseAux,
    UpdateStage { alert_message: Option<String>, show_time: Option<bool>, green_screen: Option<bool> },
    UpdateObs { obs: Box<ObsSettings> },
    AcceptVoiceCandidate { candidate_id: String },
    DismissVoiceCandidate { candidate_id: String },
    IngestTranscript { text: String },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AuxControlCmd {
    TogglePause,
    ToggleMute,
    Play,
    Pause,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "event", rename_all = "snake_case")]
pub enum WsServerEvent {
    Snapshot(Box<LiveSnapshot>),
    ScheduleUpdated { schedule: Vec<ScheduleItem> },
    VoiceLevel { rms: f32 },
    Error { message: String },
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detection_candidate_backward_compat_defaults() {
        let legacy_json = r#"{
            "id": "cand-1",
            "transcript_snippet": "john 3 16",
            "book": 43,
            "chapter": 3,
            "verse": 16,
            "end_verse": null,
            "ref_label": "John 3:16",
            "preview_text": "For God so loved the world",
            "confidence": 0.96,
            "match_kind": "spoken_reference",
            "detected_at_ms": 1700000000000
        }"#;
        let parsed: DetectionCandidate = serde_json::from_str(legacy_json).unwrap();
        assert_eq!(parsed.kind, CandidateTargetKind::Verse);
        assert_eq!(parsed.song_id, None);
        assert_eq!(parsed.title, "");
        assert_eq!(parsed.book, 43);
        assert_eq!(parsed.match_kind, MatchKind::SpokenReference);
    }

    #[test]
    fn presentation_mode_lyrics_backward_compat() {
        let legacy_json = r#"{
            "type": "lyrics",
            "song_id": 7,
            "title": "Amazing Grace",
            "slide_idx": 0,
            "total_slides": 4,
            "primary": "Amazing grace",
            "secondary": null,
            "primary_next": null,
            "secondary_next": null,
            "primary_font": "Cabin",
            "secondary_font": null,
            "copyright": "Public Domain"
        }"#;
        let parsed: PresentationMode = serde_json::from_str(legacy_json).unwrap();
        match parsed {
            PresentationMode::Lyrics {
                stanza_label,
                is_title_slide,
                show_copyright_footer,
                obs_primary,
                obs_secondary,
                obs_sub_index,
                obs_sub_count,
                ..
            } => {
                assert!(stanza_label.is_none());
                assert!(!is_title_slide);
                assert!(show_copyright_footer);
                assert!(obs_primary.is_empty());
                assert!(obs_secondary.is_none());
                assert_eq!(obs_sub_index, 0);
                assert_eq!(obs_sub_count, 1);
            }
            other => panic!("Expected lyrics mode, got {other:?}"),
        }
    }
}
