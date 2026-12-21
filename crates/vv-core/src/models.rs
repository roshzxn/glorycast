use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum Justification {
    Left = 0,
    #[default]
    Center = 1,
    Right = 2,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BibleRef {
    pub book: u8,
    pub chapter: u16,
    pub verse: u16,
    pub end_verse: Option<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BibleVersionMeta {
    pub id: i64,
    pub name: String,
    pub file_slug: String,
    pub selected_font: String,
    pub copyright: String,
    pub left_to_right: bool,
    pub booknames: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BibleVerseRow {
    pub book: u8,
    pub chapter: u16,
    pub verse: u16,
    pub word: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BibleSearchHit {
    pub version_id: i64,
    pub book: u8,
    pub chapter: u16,
    pub verse: u16,
    pub word: String,
    pub rank: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CrossReferenceItem {
    pub book: u8,
    pub start_chapter: u16,
    pub start_verse: u16,
    pub end_chapter: u16,
    pub end_verse: u16,
    pub weight: i32,
    pub verse_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SongSlidePair {
    pub index: usize,
    pub primary: String,
    pub secondary: Option<String>,
    #[serde(default)]
    pub stanza_label: Option<String>,
    #[serde(default)]
    pub is_title_slide: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SongRecord {
    pub id: i64,
    pub name: String,
    pub title2: String,
    pub category: String,
    pub subcat: String,
    pub font: String,
    pub font2: String,
    pub lyrics: String,
    pub lyrics2: String,
    pub slideseq: String,
    pub key: String,
    pub tags: String,
    pub copy: String,
    pub notes: String,
    pub yvideo: String,
    pub bkgndfname: String,
    pub timestamp: String,
    pub rating: i32,
    pub chordsavailable: bool,
    pub usagecount: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SongSummary {
    pub id: i64,
    pub name: String,
    pub title2: String,
    pub category: String,
    pub subcat: String,
    pub font: String,
    pub chordsavailable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChordRecord {
    pub id: i64,
    pub title: String,
    pub lyrics: String,
    pub chords: String,
    pub key: String,
    pub chordsby: String,
    pub timestamp: String,
    pub bpm: i32,
    pub notes: String,
    pub timesignature: String,
    pub rhythm: String,
    pub complexity: String,
    pub tags: String,
    pub rating: i32,
    pub original: bool,
    pub usagecount: i32,
    pub category: String,
    pub additional: String,
    pub songnum: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum VerticalAlign {
    Top,
    #[default]
    Center,
    Bottom,
}

fn d_true_theme() -> bool { true }
fn d_hdr_left() -> i32 { 520 }
fn d_hdr_top() -> i32 { 26 }
fn d_hdr_right() -> i32 { 1400 }
fn d_hdr_bottom() -> i32 { 94 }
fn d_hdr_font() -> String { "Baloo Thambi".to_string() }
fn d_hdr_size() -> u16 { 38 }
fn d_hdr_bg() -> String { "#ffffff".to_string() }
fn d_hdr_opacity() -> f32 { 0.94 }
fn d_hdr_txt() -> String { "#111827".to_string() }
fn d_hdr_radius() -> u16 { 14 }
fn d_font_weight() -> u16 { 700 }
fn d_min_font() -> u16 { 22 }
fn d_outline_w() -> f32 { 4.0 }
fn d_black_hex() -> String { "#000000".to_string() }
fn d_white_hex() -> String { "#ffffff".to_string() }
fn d_shadow_blur() -> u16 { 14 }
fn d_box_opacity() -> f32 { 0.72 }
fn d_border_w() -> u16 { 3 }
fn d_box_radius() -> u16 { 16 }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThemePreset {
    pub theme_name: String,
    pub theme_description: String,
    pub content1_left: i32,
    pub content1_top: i32,
    pub content1_right: i32,
    pub content1_bottom: i32,
    pub content2_left: i32,
    pub content2_top: i32,
    pub content2_right: i32,
    pub content2_bottom: i32,
    pub show_primary_lang: bool,
    pub enable_uppercase: bool,
    pub enable_border: bool,
    pub enable_black_box: bool,
    pub swap_translations: bool,
    pub enable_line_wrap: bool,
    pub enable_shadow: bool,
    pub enable_header_box: bool,
    pub enable_outline: bool,
    pub max_font_size: u16,
    pub line_height: String,
    pub justification: Justification,
    // Extended GloryCast Studio Theme Builder fields
    #[serde(default = "d_hdr_left")]
    pub header_left: i32,
    #[serde(default = "d_hdr_top")]
    pub header_top: i32,
    #[serde(default = "d_hdr_right")]
    pub header_right: i32,
    #[serde(default = "d_hdr_bottom")]
    pub header_bottom: i32,
    #[serde(default = "d_true_theme")]
    pub header_auto_width: bool,
    #[serde(default = "d_hdr_font")]
    pub header_font: String,
    #[serde(default = "d_hdr_size")]
    pub header_font_size: u16,
    #[serde(default = "d_hdr_bg")]
    pub header_bg_color: String,
    #[serde(default = "d_hdr_opacity")]
    pub header_bg_opacity: f32,
    #[serde(default = "d_hdr_txt")]
    pub header_text_color: String,
    #[serde(default = "d_hdr_radius")]
    pub header_radius: u16,
    #[serde(default)]
    pub primary_font: String,
    #[serde(default)]
    pub secondary_font: String,
    #[serde(default = "d_font_weight")]
    pub font_weight: u16,
    #[serde(default = "d_min_font")]
    pub min_font_size: u16,
    #[serde(default)]
    pub letter_spacing: f32,
    #[serde(default = "d_outline_w")]
    pub outline_width: f32,
    #[serde(default = "d_black_hex")]
    pub outline_color: String,
    #[serde(default = "d_shadow_blur")]
    pub shadow_blur: u16,
    #[serde(default = "d_black_hex")]
    pub shadow_color: String,
    #[serde(default)]
    pub vertical_align: VerticalAlign,
    #[serde(default = "d_true_theme")]
    pub proportional_split: bool,
    #[serde(default)]
    pub text1_color_override: String,
    #[serde(default)]
    pub text2_color_override: String,
    #[serde(default = "d_black_hex")]
    pub box_bg_color: String,
    #[serde(default = "d_box_opacity")]
    pub box_bg_opacity: f32,
    #[serde(default = "d_white_hex")]
    pub box_border_color: String,
    #[serde(default = "d_border_w")]
    pub box_border_width: u16,
    #[serde(default = "d_box_radius")]
    pub box_radius: u16,
    #[serde(default)]
    pub background_override: String,
    #[serde(default)]
    pub overlay_scrim_opacity: f32,
}

impl Default for ThemePreset {
    fn default() -> Self {
        Self {
            theme_name: "Full screen - Horizontal".to_string(),
            theme_description: "Full screen dual translation horizontal layout".to_string(),
            content1_left: 80,
            content1_top: 130,
            content1_right: 1835,
            content1_bottom: 550,
            content2_left: 80,
            content2_top: 550,
            content2_right: 1835,
            content2_bottom: 970,
            show_primary_lang: false,
            enable_uppercase: false,
            enable_border: false,
            enable_black_box: false,
            swap_translations: false,
            enable_line_wrap: false,
            enable_shadow: true,
            enable_header_box: true,
            enable_outline: true,
            max_font_size: 80,
            line_height: String::new(),
            justification: Justification::Center,
            header_left: d_hdr_left(),
            header_top: d_hdr_top(),
            header_right: d_hdr_right(),
            header_bottom: d_hdr_bottom(),
            header_auto_width: true,
            header_font: d_hdr_font(),
            header_font_size: d_hdr_size(),
            header_bg_color: d_hdr_bg(),
            header_bg_opacity: d_hdr_opacity(),
            header_text_color: d_hdr_txt(),
            header_radius: d_hdr_radius(),
            primary_font: String::new(),
            secondary_font: String::new(),
            font_weight: d_font_weight(),
            min_font_size: d_min_font(),
            letter_spacing: 0.0,
            outline_width: d_outline_w(),
            outline_color: d_black_hex(),
            shadow_blur: d_shadow_blur(),
            shadow_color: d_black_hex(),
            vertical_align: VerticalAlign::Center,
            proportional_split: true,
            text1_color_override: String::new(),
            text2_color_override: String::new(),
            box_bg_color: d_black_hex(),
            box_bg_opacity: d_box_opacity(),
            box_border_color: d_white_hex(),
            box_border_width: d_border_w(),
            box_radius: d_box_radius(),
            background_override: String::new(),
            overlay_scrim_opacity: 0.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ScheduleItem {
    Verse {
        id: String,
        book: u8,
        chapter: u16,
        verse: u16,
        label: String,
    },
    Song {
        id: String,
        song_id: i64,
        title: String,
    },
    Note {
        id: String,
        title: String,
        body: String,
    },
    Media {
        id: String,
        title: String,
        asset_url: String,
        media_kind: MediaKind,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaKind {
    Image,
    Video,
    Audio,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum ObsBgMode {
    #[default]
    Transparent,
    GreenScreen,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum ObsPosition {
    #[default]
    BottomThird,
    BottomLeft,
    BottomRight,
    TopThird,
    TopLeft,
    TopRight,
    FullOverlay,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum ObsCardVariant {
    #[default]
    AccentBar,
    GlassCard,
    GradientBanner,
    SplitBadge,
    FloatingOutline,
    BroadcastTicker,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum ObsAnimationKind {
    #[default]
    SlideUp,
    SlideLeft,
    Fade,
    ZoomSoft,
    None,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ObsOverlayStyle {
    pub preset_id: String,
    pub variant: ObsCardVariant,
    pub animation: ObsAnimationKind,
    pub max_width_pct: u16,
    pub edge_margin_px: u16,
    pub padding_x_px: u16,
    pub padding_y_px: u16,
    pub border_radius_px: u16,
    pub text_align: Justification,
    pub bg_color: String,
    pub bg_color_secondary: String,
    pub bg_opacity: f32,
    pub backdrop_blur_px: u16,
    pub border_width_px: u16,
    pub border_color: String,
    pub border_opacity: f32,
    pub accent_color: String,
    pub accent_width_px: u16,
    pub show_header_badge: bool,
    pub header_uppercase: bool,
    pub header_bg_color: String,
    pub header_bg_opacity: f32,
    pub header_text_color: String,
    pub header_font_size_px: u16,
    pub primary_font: String,
    pub primary_font_size_px: u16,
    pub primary_color: String,
    pub primary_weight: u16,
    pub secondary_font: String,
    pub secondary_font_size_px: u16,
    pub secondary_color: String,
    pub text_shadow: bool,
    pub text_outline_px: f32,
    pub text_outline_color: String,
    pub show_copyright: bool,
}

impl Default for ObsOverlayStyle {
    fn default() -> Self {
        Self {
            preset_id: "sapphire-accent".to_string(),
            variant: ObsCardVariant::AccentBar,
            animation: ObsAnimationKind::SlideUp,
            max_width_pct: 82,
            edge_margin_px: 40,
            padding_x_px: 28,
            padding_y_px: 18,
            border_radius_px: 16,
            text_align: Justification::Left,
            bg_color: "#020617".to_string(),
            bg_color_secondary: "#0f172a".to_string(),
            bg_opacity: 0.90,
            backdrop_blur_px: 12,
            border_width_px: 1,
            border_color: "#ffffff".to_string(),
            border_opacity: 0.15,
            accent_color: "#38bdf8".to_string(),
            accent_width_px: 4,
            show_header_badge: true,
            header_uppercase: true,
            header_bg_color: "#38bdf8".to_string(),
            header_bg_opacity: 0.18,
            header_text_color: "#7dd3fc".to_string(),
            header_font_size_px: 18,
            primary_font: String::new(),
            primary_font_size_px: 34,
            primary_color: "#ffffff".to_string(),
            primary_weight: 600,
            secondary_font: String::new(),
            secondary_font_size_px: 22,
            secondary_color: "#cbd5e1".to_string(),
            text_shadow: true,
            text_outline_px: 0.0,
            text_outline_color: "#000000".to_string(),
            show_copyright: false,
        }
    }
}

impl ObsOverlayStyle {
    /// Separate broadcast-clean default style tailored for worship song lyrics (centered translucent 2-line Broadcast Subtitle Bar, zero header/copyright clutter).
    pub fn default_song() -> Self {
        Self {
            preset_id: "worship_2line_bar".to_string(),
            variant: ObsCardVariant::GlassCard,
            animation: ObsAnimationKind::Fade,
            max_width_pct: 90,
            edge_margin_px: 36,
            padding_x_px: 32,
            padding_y_px: 14,
            border_radius_px: 16,
            text_align: Justification::Center,
            bg_color: "#090d16".to_string(),
            bg_color_secondary: "#131c2e".to_string(),
            bg_opacity: 0.80,
            backdrop_blur_px: 14,
            border_width_px: 1,
            border_color: "#ffffff".to_string(),
            border_opacity: 0.14,
            accent_color: "#38bdf8".to_string(),
            accent_width_px: 0,
            show_header_badge: false,
            header_uppercase: true,
            header_bg_color: "#090d16".to_string(),
            header_bg_opacity: 0.72,
            header_text_color: "#fde047".to_string(),
            header_font_size_px: 18,
            primary_font: String::new(),
            primary_font_size_px: 38,
            primary_color: "#ffffff".to_string(),
            primary_weight: 700,
            secondary_font: String::new(),
            secondary_font_size_px: 24,
            secondary_color: "#e2e8f0".to_string(),
            text_shadow: true,
            text_outline_px: 0.0,
            text_outline_color: "#000000".to_string(),
            show_copyright: false,
        }
    }

    /// Clamps numeric layout and opacity fields into valid broadcast ranges.
    pub fn normalize(&mut self) {
        self.max_width_pct = self.max_width_pct.clamp(50, 100);
        self.edge_margin_px = self.edge_margin_px.clamp(12, 140);
        self.padding_x_px = self.padding_x_px.clamp(8, 120);
        self.padding_y_px = self.padding_y_px.clamp(6, 96);
        self.border_radius_px = self.border_radius_px.clamp(0, 64);
        self.bg_opacity = self.bg_opacity.clamp(0.0, 1.0);
        self.backdrop_blur_px = self.backdrop_blur_px.clamp(0, 48);
        self.border_width_px = self.border_width_px.clamp(0, 12);
        self.border_opacity = self.border_opacity.clamp(0.0, 1.0);
        self.accent_width_px = self.accent_width_px.clamp(0, 24);
        self.header_bg_opacity = self.header_bg_opacity.clamp(0.0, 1.0);
        self.header_font_size_px = self.header_font_size_px.clamp(10, 48);
        self.primary_font_size_px = self.primary_font_size_px.clamp(16, 120);
        self.primary_weight = self.primary_weight.clamp(300, 900);
        self.secondary_font_size_px = self.secondary_font_size_px.clamp(12, 96);
        self.text_outline_px = self.text_outline_px.clamp(0.0, 12.0);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct ObsPreset {
    pub id: String,
    pub name: String,
    pub description: String,
    pub position: ObsPosition,
    pub style: ObsOverlayStyle,
}

fn d_song_obs_pos() -> ObsPosition {
    ObsPosition::BottomThird
}
fn d_song_obs_style() -> ObsOverlayStyle {
    ObsOverlayStyle::default_song()
}
fn d_obs_song_max_lines() -> u8 {
    2
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ObsSettings {
    #[serde(default = "d_true_theme")]
    pub enabled: bool,
    #[serde(default = "d_true_theme")]
    pub verse_enable: bool,
    #[serde(default = "d_true_theme")]
    pub song_enable: bool,
    pub bg_mode: ObsBgMode,
    pub theme_index: usize,
    pub show_secondary: bool,
    pub position: ObsPosition,
    #[serde(default = "d_true_theme")]
    pub song_separate: bool,
    #[serde(default = "d_song_obs_pos")]
    pub song_position: ObsPosition,
    #[serde(default)]
    pub song_show_secondary: bool,
    #[serde(default = "d_obs_song_max_lines")]
    pub song_max_lines: u8,
    #[serde(default = "d_song_obs_style")]
    pub song_style: ObsOverlayStyle,
    pub obs_ws_enabled: bool,
    pub obs_ws_url: String,
    pub obs_ws_password: String,
    pub scene_on_verse: String,
    pub scene_on_lyrics: String,
    pub scene_on_blank: String,
    #[serde(default)]
    pub test_overlay: bool,
    #[serde(default)]
    pub style: ObsOverlayStyle,
    #[serde(default)]
    pub custom_presets: Vec<ObsPreset>,
}

impl Default for ObsSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            verse_enable: true,
            song_enable: true,
            bg_mode: ObsBgMode::Transparent,
            theme_index: 0,
            show_secondary: true,
            position: ObsPosition::BottomThird,
            song_separate: true,
            song_position: ObsPosition::BottomThird,
            song_show_secondary: false,
            song_max_lines: 2,
            song_style: ObsOverlayStyle::default_song(),
            obs_ws_enabled: false,
            obs_ws_url: "ws://127.0.0.1:4455".to_string(),
            obs_ws_password: String::new(),
            scene_on_verse: String::new(),
            scene_on_lyrics: String::new(),
            scene_on_blank: String::new(),
            test_overlay: false,
            style: ObsOverlayStyle::default(),
            custom_presets: Vec::new(),
        }
    }
}

impl ObsSettings {
    /// Normalizes active Verse and Song styles and custom presets into safe bounds.
    pub fn normalize(&mut self) {
        self.song_max_lines = self.song_max_lines.min(8);
        self.style.normalize();
        self.song_style.normalize();
        for preset in &mut self.custom_presets {
            preset.style.normalize();
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoteSettings {
    pub enabled: bool,
    pub port: u16,
    pub require_pin: bool,
    pub pin: String,
    pub legacy_http_compat: bool,
}

impl Default for RemoteSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            port: 50010,
            require_pin: true,
            pin: "4829".to_string(),
            legacy_http_compat: true,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SttProviderKind {
    WhisperLocalCli,
    OpenAiCompatible,
    TranscriptOnly,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VoiceSettings {
    pub enabled: bool,
    pub input_device: Option<String>,
    pub provider: SttProviderKind,
    pub api_endpoint: String,
    pub api_key: String,
    pub model_name: String,
    pub language_hint: String,
    pub auto_project_threshold: Option<f32>,
    pub min_candidate_confidence: f32,
}

impl Default for VoiceSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            input_device: None,
            provider: SttProviderKind::TranscriptOnly,
            api_endpoint: "https://api.groq.com/openai/v1/audio/transcriptions".to_string(),
            api_key: String::new(),
            model_name: "whisper-large-v3-turbo".to_string(),
            language_hint: "ta,en".to_string(),
            auto_project_threshold: None,
            min_candidate_confidence: 0.45,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DisplayMonitorInfo {
    pub index: usize,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NativeWindowKind {
    Projector,
    Stageview,
    Aux,
    Obs,
    Remote,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum WindowManagerCommand {
    Open {
        kind: NativeWindowKind,
        monitor_index: Option<usize>,
        fullscreen: bool,
        url: String,
    },
    Close {
        kind: NativeWindowKind,
    },
    ToggleFullscreen {
        kind: NativeWindowKind,
    },
}

fn d_up_next_font_size() -> u16 {
    36
}
fn d_up_next_color() -> String {
    "#CBD5E1".to_string()
}
fn d_chord_font_size() -> u16 {
    22
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct StageMonitorSettings {
    pub show_time: bool,
    pub show_header: bool,
    pub show_up_next: bool,
    pub show_secondary: bool,
    pub show_chords: bool,
    pub mirror_program: bool,
    pub green_screen: bool,
    pub bg_color: String,
    pub primary_color: String,
    pub secondary_color: String,
    pub primary_font: String,
    pub max_font_size: u16,
    pub padding_px: u16,
    pub text_align: Justification,
    #[serde(default = "d_up_next_font_size")]
    pub up_next_font_size: u16,
    #[serde(default = "d_up_next_color")]
    pub up_next_color: String,
    #[serde(default = "d_chord_font_size")]
    pub chord_font_size: u16,
}

impl Default for StageMonitorSettings {
    fn default() -> Self {
        Self {
            show_time: false,
            show_header: false,
            show_up_next: false,
            show_secondary: true,
            show_chords: true,
            mirror_program: false,
            green_screen: false,
            bg_color: "#000000".to_string(),
            primary_color: "#FFFFFF".to_string(),
            secondary_color: "#FDE68A".to_string(),
            primary_font: String::new(),
            max_font_size: 160,
            padding_px: 36,
            text_align: Justification::Center,
            up_next_font_size: d_up_next_font_size(),
            up_next_color: d_up_next_color(),
            chord_font_size: d_chord_font_size(),
        }
    }
}

impl StageMonitorSettings {
    /// Clamps stage monitor sizing and padding into safe screen ranges.
    pub fn normalize(&mut self) {
        self.max_font_size = self.max_font_size.clamp(48, 240);
        self.padding_px = self.padding_px.clamp(8, 120);
        self.up_next_font_size = self.up_next_font_size.clamp(16, 96);
        self.chord_font_size = self.chord_font_size.clamp(12, 48);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ScreenSettings {
    #[serde(default = "d_true_theme")]
    pub main_screen_enable: bool,
    #[serde(default = "d_true_theme")]
    pub main_verse_enable: bool,
    #[serde(default)]
    pub main_song_enable: bool,
    pub main_monitor_index: Option<usize>,
    pub main_fullscreen: Option<bool>,
    pub stage_screen_enable: bool,
    #[serde(default = "d_true_theme")]
    pub stage_output_enable: bool,
    #[serde(default = "d_true_theme")]
    pub stage_verse_enable: bool,
    #[serde(default = "d_true_theme")]
    pub stage_song_enable: bool,
    pub stage_monitor_index: Option<usize>,
    pub stage_fullscreen: bool,
    #[serde(default = "d_true_theme")]
    pub aux_screen_enable: bool,
    pub aux_monitor_index: Option<usize>,
    pub aux_fullscreen: bool,
    pub auto_open_on_present: bool,
}

impl Default for ScreenSettings {
    fn default() -> Self {
        Self {
            main_screen_enable: true,
            main_verse_enable: true,
            main_song_enable: false,
            main_monitor_index: None,
            main_fullscreen: None,
            stage_screen_enable: false,
            stage_output_enable: true,
            stage_verse_enable: true,
            stage_song_enable: true,
            stage_monitor_index: None,
            stage_fullscreen: false,
            aux_screen_enable: true,
            aux_monitor_index: None,
            aux_fullscreen: false,
            auto_open_on_present: true,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum UiThemeKind {
    #[default]
    Oled,
    Midnight,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum LyricsTitleMode {
    #[default]
    Off,
    FirstSlide,
    AllSlides,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub version1_id: i64,
    pub version2_id: Option<i64>,
    pub show_dual_in_projector: bool,
    pub two_verses_per_slide: bool,
    pub book_name_style: u8,
    pub book_selection_in_english: bool,
    pub dark_mode: bool,
    #[serde(default)]
    pub ui_theme: UiThemeKind,
    pub active_verse_theme: usize,
    pub active_lyrics_theme: usize,
    pub background_asset: Option<String>,
    pub is_video_background: bool,
    pub logo_asset: Option<String>,
    pub shaded_background: bool,
    pub layer_color: String,
    pub text1_color: String,
    pub text2_color: String,
    #[serde(default)]
    pub song_visuals_separate: bool,
    #[serde(default)]
    pub song_background_asset: Option<String>,
    #[serde(default)]
    pub song_is_video_background: bool,
    #[serde(default)]
    pub song_shaded_background: bool,
    #[serde(default = "d_black_hex")]
    pub song_layer_color: String,
    #[serde(default = "d_white_hex")]
    pub song_text1_color: String,
    #[serde(default = "d_white_hex")]
    pub song_text2_color: String,
    pub enable_transition: bool,
    pub show_date: bool,
    pub show_vv_logo: bool,
    pub show_custom_logo: bool,
    pub logo_line1: String,
    pub logo_line2: String,
    pub show_lyrics_two_lines: bool,
    pub hide_stanza_number: bool,
    #[serde(default)]
    pub lyrics_lines_per_slide: u8,
    #[serde(default)]
    pub lyrics_title_mode: LyricsTitleMode,
    #[serde(default)]
    pub lyrics_show_slide_counter: bool,
    #[serde(default = "d_true_theme")]
    pub lyrics_show_secondary: bool,
    #[serde(default = "d_true_theme")]
    pub lyrics_use_song_font: bool,
    #[serde(default)]
    pub lyrics_show_title_intro: bool,
    #[serde(default = "d_true_theme")]
    pub lyrics_show_copyright_footer: bool,
    pub obs: ObsSettings,
    pub remote: RemoteSettings,
    pub voice: VoiceSettings,
    #[serde(default)]
    pub screens: ScreenSettings,
    #[serde(default)]
    pub stage_monitor: StageMonitorSettings,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            version1_id: 1,
            version2_id: Some(2),
            show_dual_in_projector: true,
            two_verses_per_slide: false,
            book_name_style: 1,
            book_selection_in_english: false,
            dark_mode: true,
            ui_theme: UiThemeKind::default(),
            active_verse_theme: 0,
            active_lyrics_theme: 9,
            background_asset: None,
            is_video_background: false,
            logo_asset: None,
            shaded_background: false,
            layer_color: "#000000".to_string(),
            text1_color: "#FFFFFF".to_string(),
            text2_color: "#FFFFFF".to_string(),
            song_visuals_separate: true,
            song_background_asset: None,
            song_is_video_background: false,
            song_shaded_background: false,
            song_layer_color: "#000000".to_string(),
            song_text1_color: "#FFFFFF".to_string(),
            song_text2_color: "#FFFFFF".to_string(),
            enable_transition: true,
            show_date: false,
            show_vv_logo: false,
            show_custom_logo: false,
            logo_line1: "GloryCast".to_string(),
            logo_line2: "Worship Presenter".to_string(),
            show_lyrics_two_lines: false,
            hide_stanza_number: true,
            lyrics_lines_per_slide: 0,
            lyrics_title_mode: LyricsTitleMode::Off,
            lyrics_show_slide_counter: false,
            lyrics_show_secondary: true,
            lyrics_use_song_font: true,
            lyrics_show_title_intro: false,
            lyrics_show_copyright_footer: true,
            obs: ObsSettings::default(),
            remote: RemoteSettings::default(),
            voice: VoiceSettings::default(),
            screens: ScreenSettings::default(),
            stage_monitor: StageMonitorSettings::default(),
        }
    }
}

impl AppConfig {
    /// Resolves effective lines per slide for lyrics (`0` = full stanza, `N >= 1` = N lines per slide).
    pub fn effective_lyrics_lines_per_slide(&self) -> usize {
        if self.lyrics_lines_per_slide > 0 {
            self.lyrics_lines_per_slide as usize
        } else if self.show_lyrics_two_lines {
            2
        } else {
            0
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ui_theme_kind_defaults_and_serde() {
        assert_eq!(UiThemeKind::default(), UiThemeKind::Oled);
        assert_eq!(serde_json::to_string(&UiThemeKind::Oled).unwrap(), "\"oled\"");
        assert_eq!(
            serde_json::to_string(&UiThemeKind::Midnight).unwrap(),
            "\"midnight\""
        );
        assert_eq!(
            serde_json::from_str::<UiThemeKind>("\"oled\"").unwrap(),
            UiThemeKind::Oled
        );
        assert_eq!(
            serde_json::from_str::<UiThemeKind>("\"midnight\"").unwrap(),
            UiThemeKind::Midnight
        );
    }

    #[test]
    fn app_config_backward_compat_without_ui_theme() {
        let mut val = serde_json::to_value(AppConfig::default()).unwrap();
        let obj = val.as_object_mut().unwrap();
        obj.remove("ui_theme");
        obj.remove("lyrics_lines_per_slide");
        obj.remove("lyrics_title_mode");
        obj.remove("lyrics_show_slide_counter");
        obj.remove("lyrics_show_secondary");
        obj.remove("lyrics_use_song_font");
        obj.remove("lyrics_show_title_intro");
        obj.remove("lyrics_show_copyright_footer");
        obj.remove("song_visuals_separate");
        obj.remove("song_text1_color");
        obj.insert("dark_mode".to_string(), serde_json::Value::Bool(false));

        let parsed: AppConfig = serde_json::from_value(val).unwrap();
        assert!(!parsed.dark_mode);
        assert_eq!(parsed.ui_theme, UiThemeKind::Oled);
        assert_eq!(parsed.lyrics_lines_per_slide, 0);
        assert_eq!(parsed.lyrics_title_mode, LyricsTitleMode::Off);
        assert!(!parsed.lyrics_show_slide_counter);
        assert!(parsed.lyrics_show_secondary);
        assert!(parsed.lyrics_use_song_font);
        assert!(!parsed.lyrics_show_title_intro);
        assert!(parsed.lyrics_show_copyright_footer);
        assert!(parsed.obs.song_separate);
        assert_eq!(parsed.obs.song_style.preset_id, "worship_2line_bar");
        assert_eq!(parsed.obs.song_max_lines, 2);
        assert!(!parsed.obs.song_show_secondary);
        assert!(!parsed.song_visuals_separate);
        assert_eq!(parsed.song_text1_color, "#ffffff");
    }

    #[test]
    fn obs_settings_separate_song_style_backward_compat_and_normalize() {
        let mut obs = ObsSettings::default();
        assert!(obs.song_separate);
        assert_eq!(obs.style.preset_id, "sapphire-accent");
        assert_eq!(obs.song_style.preset_id, "worship_2line_bar");
        assert_eq!(obs.song_max_lines, 2);
        assert!(!obs.song_show_secondary);
        assert!(!obs.song_style.show_header_badge);
        assert!(!obs.song_style.show_copyright);
        assert!(obs.enabled);
        assert!(obs.verse_enable);
        assert!(obs.song_enable);
        let screens = ScreenSettings::default();
        assert!(screens.main_screen_enable);
        assert!(screens.main_verse_enable);
        assert!(!screens.main_song_enable);
        assert!(screens.stage_output_enable);
        assert!(screens.aux_screen_enable);
        obs.song_style.max_width_pct = 20;
        obs.song_max_lines = 40;
        obs.normalize();
        assert_eq!(obs.song_style.max_width_pct, 50);
        assert_eq!(obs.song_max_lines, 8);
    }

    #[test]
    fn obs_settings_backward_compat_without_style_or_custom_presets() {
        let legacy_json = r#"{
            "bg_mode": "transparent",
            "theme_index": 0,
            "show_secondary": true,
            "position": "bottom_third",
            "obs_ws_enabled": false,
            "obs_ws_url": "ws://127.0.0.1:4455",
            "obs_ws_password": "",
            "scene_on_verse": "Bible",
            "scene_on_lyrics": "Worship",
            "scene_on_blank": ""
        }"#;
        let parsed: ObsSettings = serde_json::from_str(legacy_json).unwrap();
        assert_eq!(parsed.bg_mode, ObsBgMode::Transparent);
        assert_eq!(parsed.position, ObsPosition::BottomThird);
        assert_eq!(parsed.scene_on_verse, "Bible");
        assert_eq!(parsed.style.variant, ObsCardVariant::AccentBar);
        assert_eq!(parsed.style.animation, ObsAnimationKind::SlideUp);
        assert_eq!(parsed.style.max_width_pct, 82);
        assert_eq!(parsed.style.edge_margin_px, 40);
        assert_eq!(parsed.song_max_lines, 2);
        assert!(!parsed.song_show_secondary);
        assert!(parsed.custom_presets.is_empty());

        let mut custom = parsed.clone();
        custom.position = ObsPosition::BottomLeft;
        custom.style.variant = ObsCardVariant::GlassCard;
        custom.style.max_width_pct = 200;
        custom.style.edge_margin_px = 4;
        custom.normalize();
        assert_eq!(custom.style.max_width_pct, 100);
        assert_eq!(custom.style.edge_margin_px, 12);
    }

    #[test]
    fn song_slide_pair_backward_compat() {
        let legacy_json = r#"{"index":0,"primary":"Amazing Grace","secondary":null}"#;
        let parsed: SongSlidePair = serde_json::from_str(legacy_json).unwrap();
        assert_eq!(parsed.index, 0);
        assert_eq!(parsed.primary, "Amazing Grace");
        assert!(parsed.secondary.is_none());
        assert!(parsed.stanza_label.is_none());
        assert!(!parsed.is_title_slide);
    }

    #[test]
    fn app_config_effective_lyrics_lines_compat() {
        let mut cfg = AppConfig::default();
        assert_eq!(cfg.effective_lyrics_lines_per_slide(), 0);
        cfg.show_lyrics_two_lines = true;
        assert_eq!(cfg.effective_lyrics_lines_per_slide(), 2);
        cfg.lyrics_lines_per_slide = 4;
        assert_eq!(cfg.effective_lyrics_lines_per_slide(), 4);
    }

    #[test]
    fn app_config_round_trip_with_midnight_theme() {
        let mut cfg = AppConfig::default();
        assert!(cfg.dark_mode);
        assert_eq!(cfg.ui_theme, UiThemeKind::Oled);

        cfg.ui_theme = UiThemeKind::Midnight;
        let json = serde_json::to_string(&cfg).unwrap();
        let decoded: AppConfig = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.ui_theme, UiThemeKind::Midnight);
        assert!(decoded.dark_mode);
    }
}
