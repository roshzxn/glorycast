use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TickerSeparator {
    Cross,
    Dot,
    Diamond,
    Bar,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TickerEntranceAnim {
    SlideUp,
    CurtainWipe,
    ExpandCenter,
    Fade,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LowerThirdPosition {
    BottomLeft,
    BottomCenter,
    BottomRight,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LowerThirdLayoutVariant {
    BerachahCard,
    MinimalSplit,
    EditorialBoxes,
    OutlineFrame,
    RacingCyber,
    DiagonalSlash,
    BoldShadow,
    GoldenOrnamental,
    LiveCallout,
    GlassPillCapsule,
    NewspaperHeadline,
    SidebarDrawer,
    LiquidRibbonTag,
    BerachahFullBanner,
}

impl Default for LowerThirdLayoutVariant {
    fn default() -> Self {
        Self::BerachahCard
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LowerThirdAnimation {
    AnchorUnfold,
    SlideWipe,
    GlassRise,
    SplitRibbon,
    CinemaFade,
    CurtainReveal,
    ElasticPop,
    FlipUnfold,
    GlitchFlicker,
    KineticSplit,
    DiagonalSweep,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LogoShape {
    Circle,
    RoundedSquare,
    None,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LogoEntrance {
    SpinSettle,
    PopScale,
    Fade,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LogoPosition {
    Left,
    Right,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TextAlign {
    Left,
    Center,
    Right,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ContactPosition {
    BottomRight,
    BottomCenter,
    BottomLeft,
    TopRight,
    TopCenter,
    TopLeft,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ContactLayoutVariant {
    StudioCard,
    CompactPill,
    SplitBadgeCard,
    MinimalStrip,
    FullBanner,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ContactIconShape {
    Squircle,
    Circle,
    None,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ContactAnimation {
    ObsidianScan,
    BrandRibbon,
    GlassPop,
    MinimalSlide,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ContactIconKind {
    Phone,
    Whatsapp,
    Prayer,
    Giving,
    Globe,
    Logo,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LowerThirdTriggerAction {
    Show,
    Hide,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ContactTriggerAction {
    Play,
    Pause,
    ForceOut,
    Pin,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct LayerStyleOverride {
    pub use_custom_colors: bool,
    pub bg_primary: String,
    pub bg_secondary: String,
    pub bg_opacity: f64,
    pub backdrop_blur_px: f64,
    pub border_color: String,
    pub border_opacity: f64,
    pub border_width_px: f64,
    pub border_radius_px: f64,
    pub accent_primary: String,
    pub accent_secondary: String,
    pub badge_bg: String,
    pub badge_text: String,
    pub text_primary: String,
    pub text_secondary: String,
    pub accent_glow: bool,
    pub text_shadow: bool,
    pub enable_sheen: bool,
    pub font_family: String,
    pub tamil_font_family: String,
}

impl Default for LayerStyleOverride {
    fn default() -> Self {
        Self {
            use_custom_colors: false,
            bg_primary: "#081936".into(),
            bg_secondary: "#102854".into(),
            bg_opacity: 0.93,
            backdrop_blur_px: 14.0,
            border_color: "#ffffff".into(),
            border_opacity: 0.16,
            border_width_px: 1.0,
            border_radius_px: -1.0,
            accent_primary: "#C4161A".into(),
            accent_secondary: "#F59E0B".into(),
            badge_bg: "#C4161A".into(),
            badge_text: "#ffffff".into(),
            text_primary: "#ffffff".into(),
            text_secondary: "#e2e8f0".into(),
            accent_glow: true,
            text_shadow: true,
            enable_sheen: true,
            font_family: String::new(),
            tamil_font_family: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ContactCustomStyle {
    #[serde(flatten)]
    pub layer: LayerStyleOverride,
    pub layout_variant: ContactLayoutVariant,
    pub label_font_size_px: f64,
    pub number_font_size_px: f64,
    pub sub_text_font_size_px: f64,
    pub letter_spacing_px: f64,
    pub padding_x: f64,
    pub padding_y: f64,
    pub show_icon: bool,
    pub icon_shape: ContactIconShape,
    pub icon_size_px: f64,
    pub show_spine: bool,
    pub show_divider: bool,
    pub show_pulse_ring: bool,
    pub show_scan_beam: bool,
    pub logo_id: String,
    pub icon_bg_primary: String,
    pub icon_bg_secondary: String,
}

impl Default for ContactCustomStyle {
    fn default() -> Self {
        Self {
            layer: LayerStyleOverride::default(),
            layout_variant: ContactLayoutVariant::StudioCard,
            label_font_size_px: 13.0,
            number_font_size_px: 34.0,
            sub_text_font_size_px: 15.0,
            letter_spacing_px: 0.5,
            padding_x: 28.0,
            padding_y: 14.0,
            show_icon: true,
            icon_shape: ContactIconShape::Squircle,
            icon_size_px: 62.0,
            show_spine: true,
            show_divider: true,
            show_pulse_ring: true,
            show_scan_beam: true,
            logo_id: "berachah-default".into(),
            icon_bg_primary: "#C4161A".into(),
            icon_bg_secondary: "#F59E0B".into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OverlayThemeStyle {
    pub bg_primary: String,
    pub bg_secondary: String,
    pub bg_opacity: f64,
    pub backdrop_blur_px: f64,
    pub border_color: String,
    pub border_opacity: f64,
    pub border_width_px: f64,
    pub border_radius_px: f64,
    pub accent_primary: String,
    pub accent_secondary: String,
    pub accent_glow: bool,
    pub badge_bg: String,
    pub badge_text: String,
    pub text_primary: String,
    pub text_secondary: String,
    pub primary_font: String,
    pub tamil_font: String,
    pub text_shadow: bool,
    pub enable_sheen: bool,
}

impl Default for OverlayThemeStyle {
    fn default() -> Self {
        Self {
            bg_primary: "#081936".into(),
            bg_secondary: "#0e2249".into(),
            bg_opacity: 0.92,
            backdrop_blur_px: 14.0,
            border_color: "#ffffff".into(),
            border_opacity: 0.16,
            border_width_px: 1.0,
            border_radius_px: 16.0,
            accent_primary: "#C4161A".into(),
            accent_secondary: "#F59E0B".into(),
            accent_glow: true,
            badge_bg: "#C4161A".into(),
            badge_text: "#ffffff".into(),
            text_primary: "#ffffff".into(),
            text_secondary: "#dbeafe".into(),
            primary_font: "Inter Display".into(),
            tamil_font: "Mukta Malar".into(),
            text_shadow: true,
            enable_sheen: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TickerItem {
    pub id: String,
    pub label: String,
    pub text: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TickerConfig {
    pub visible: bool,
    pub items: Vec<TickerItem>,
    pub speed_px_per_sec: f64,
    pub height_px: f64,
    pub bottom_offset_px: f64,
    pub horizontal_margin_px: f64,
    pub offset_x: f64,
    pub scale: f64,
    pub font_size_px: f64,
    pub font_weight: f64,
    pub item_gap_px: f64,
    pub edge_fade_px: f64,
    pub pause_scroll: bool,
    pub uppercase: bool,
    pub show_badge: bool,
    pub badge_text: String,
    pub show_logo_in_badge: bool,
    pub live_dot_pulse: bool,
    pub separator: TickerSeparator,
    pub entrance_anim: TickerEntranceAnim,
    pub style: LayerStyleOverride,
}

impl Default for TickerConfig {
    fn default() -> Self {
        Self {
            visible: false,
            items: vec![
                TickerItem {
                    id: "t1".into(),
                    label: "Welcome".into(),
                    text: "Welcome to Berachah Christian Assembly — Jesus Came Ministries Live Worship".into(),
                    enabled: true,
                },
                TickerItem {
                    id: "t2".into(),
                    label: "Tamil Welcome".into(),
                    text: "பெராக்கா கிறிஸ்தவ சபை நேரலை ஆராதனைக்கு அன்புடன் வரவேற்கிறோம்".into(),
                    enabled: true,
                },
                TickerItem {
                    id: "t3".into(),
                    label: "Service Timings".into(),
                    text: "Sunday Worship Service: Morning 9:00 AM • Prayer & Fasting: Friday 10:30 AM".into(),
                    enabled: true,
                },
            ],
            speed_px_per_sec: 85.0,
            height_px: 62.0,
            bottom_offset_px: 16.0,
            horizontal_margin_px: 28.0,
            offset_x: 0.0,
            scale: 1.0,
            font_size_px: 24.0,
            font_weight: 600.0,
            item_gap_px: 28.0,
            edge_fade_px: 28.0,
            pause_scroll: false,
            uppercase: false,
            show_badge: true,
            badge_text: "BERACHAH LIVE".into(),
            show_logo_in_badge: true,
            live_dot_pulse: true,
            separator: TickerSeparator::Cross,
            entrance_anim: TickerEntranceAnim::SlideUp,
            style: LayerStyleOverride::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LowerThirdItem {
    pub id: String,
    pub name: String,
    pub role: String,
    pub sub_label: String,
    pub badge_text: String,
    pub logo_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LowerThirdTrigger {
    pub id: String,
    pub item_id: String,
    pub started_at_ms: i64,
    pub action: LowerThirdTriggerAction,
    pub auto_hide_sec: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct LowerThirdConfig {
    pub items: Vec<LowerThirdItem>,
    pub active_item_id: Option<String>,
    pub visible: bool,
    pub layout_variant: LowerThirdLayoutVariant,
    pub position: LowerThirdPosition,
    pub animation: LowerThirdAnimation,
    pub auto_hide_sec: f64,
    pub in_duration_ms: f64,
    pub out_duration_ms: f64,
    pub logo_shape: LogoShape,
    pub logo_size_px: f64,
    pub logo_glow: bool,
    pub logo_entrance: LogoEntrance,
    pub logo_position: LogoPosition,
    pub text_align: TextAlign,
    pub show_spine: bool,
    pub show_badge: bool,
    pub name_font_size_px: f64,
    pub role_font_size_px: f64,
    pub badge_font_size_px: f64,
    pub name_font_family: String,
    pub role_font_family: String,
    pub name_font_weight: f64,
    pub role_font_weight: f64,
    pub name_letter_spacing_px: f64,
    pub role_letter_spacing_px: f64,
    pub name_uppercase: bool,
    pub role_uppercase: bool,
    pub name_italic: bool,
    pub text_gap_px: f64,
    pub accent_bar_width_px: f64,
    pub badge_radius_px: f64,
    pub shadow_depth_px: f64,
    pub show_sub_label: bool,
    pub show_divider_line: bool,
    pub padding_x: f64,
    pub padding_y: f64,
    pub offset_x: f64,
    pub offset_y: f64,
    pub scale: f64,
    pub style: LayerStyleOverride,
    pub trigger: Option<LowerThirdTrigger>,
}

impl Default for LowerThirdConfig {
    fn default() -> Self {
        Self {
            items: vec![
                LowerThirdItem {
                    id: "lt1".into(),
                    name: "Pastor / Speaker Name".into(),
                    role: "Berachah Christian Assembly".into(),
                    sub_label: "Sunday Morning Word".into(),
                    badge_text: "MESSAGE".into(),
                    logo_id: "berachah-default".into(),
                },
                LowerThirdItem {
                    id: "lt2".into(),
                    name: "Worship Team".into(),
                    role: "Jesus Came Ministries".into(),
                    sub_label: "Praise & Worship".into(),
                    badge_text: "WORSHIP".into(),
                    logo_id: "berachah-default".into(),
                },
            ],
            active_item_id: Some("lt1".into()),
            visible: false,
            layout_variant: LowerThirdLayoutVariant::BerachahCard,
            position: LowerThirdPosition::BottomLeft,
            animation: LowerThirdAnimation::AnchorUnfold,
            auto_hide_sec: 0.0,
            in_duration_ms: 1150.0,
            out_duration_ms: 850.0,
            logo_shape: LogoShape::Circle,
            logo_size_px: 68.0,
            logo_glow: true,
            logo_entrance: LogoEntrance::SpinSettle,
            logo_position: LogoPosition::Left,
            text_align: TextAlign::Left,
            show_spine: true,
            show_badge: true,
            name_font_size_px: 34.0,
            role_font_size_px: 20.0,
            badge_font_size_px: 12.0,
            name_font_family: String::new(),
            role_font_family: String::new(),
            name_font_weight: 800.0,
            role_font_weight: 600.0,
            name_letter_spacing_px: 0.0,
            role_letter_spacing_px: 0.3,
            name_uppercase: false,
            role_uppercase: false,
            name_italic: false,
            text_gap_px: 3.0,
            accent_bar_width_px: 6.0,
            badge_radius_px: 999.0,
            shadow_depth_px: 9.0,
            show_sub_label: true,
            show_divider_line: true,
            padding_x: 28.0,
            padding_y: 14.0,
            offset_x: 0.0,
            offset_y: 0.0,
            scale: 1.0,
            style: LayerStyleOverride::default(),
            trigger: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactItem {
    pub id: String,
    pub label: String,
    pub number_text: String,
    pub sub_text: String,
    pub icon_kind: ContactIconKind,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactTrigger {
    pub trigger_id: String,
    pub item_id: String,
    pub started_at_ms: i64,
    pub in_duration_ms: f64,
    pub hold_duration_ms: f64,
    pub out_duration_ms: f64,
    pub action: ContactTriggerAction,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub paused_elapsed_ms: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub force_out_at_ms: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ContactConfig {
    pub items: Vec<ContactItem>,
    pub active_item_id: Option<String>,
    pub position: ContactPosition,
    pub animation: ContactAnimation,
    pub in_duration_ms: f64,
    pub hold_duration_ms: f64,
    pub out_duration_ms: f64,
    pub r#loop: bool,
    pub offset_x: f64,
    pub offset_y: f64,
    pub scale: f64,
    pub style: ContactCustomStyle,
    pub trigger: Option<ContactTrigger>,
}

impl Default for ContactConfig {
    fn default() -> Self {
        Self {
            items: vec![
                ContactItem {
                    id: "c1".into(),
                    label: "PRAYER & COUNSELLING".into(),
                    number_text: "+91 93444 53277".into(),
                    sub_text: "Call or WhatsApp for Prayer Requests".into(),
                    icon_kind: ContactIconKind::Phone,
                },
                ContactItem {
                    id: "c2".into(),
                    label: "CHURCH WHATSAPP".into(),
                    number_text: "+91 93444 53277".into(),
                    sub_text: "ஜெப விண்ணப்பங்களுக்கு தொடர்பு கொள்ளவும்".into(),
                    icon_kind: ContactIconKind::Whatsapp,
                },
            ],
            active_item_id: Some("c1".into()),
            position: ContactPosition::BottomRight,
            animation: ContactAnimation::BrandRibbon,
            in_duration_ms: 1600.0,
            hold_duration_ms: 12000.0,
            out_duration_ms: 1500.0,
            r#loop: false,
            offset_x: 0.0,
            offset_y: 0.0,
            scale: 1.0,
            style: ContactCustomStyle::default(),
            trigger: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogoAsset {
    pub id: String,
    pub name: String,
    pub url: String,
    pub builtin: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FontAsset {
    pub id: String,
    pub family: String,
    pub filename: String,
    pub format: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OverlayPreset {
    pub id: String,
    pub name: String,
    pub description: String,
    #[serde(default)]
    pub is_builtin: bool,
    pub theme: OverlayThemeStyle,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ticker_patch: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lower_third_patch: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub contact_patch: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub contact_style_patch: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum BannerLayoutVariant {
    CenterLogoSolid,
    SplitAccentBand,
    FloatingWideCard,
    TopBarRibbon,
}

impl Default for BannerLayoutVariant {
    fn default() -> Self {
        Self::CenterLogoSolid
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum BannerAnimation {
    SlideUp,
    CurtainReveal,
    CinemaFade,
    ElasticPop,
    WipeLeft,
}

impl Default for BannerAnimation {
    fn default() -> Self {
        Self::SlideUp
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum BannerPosition {
    Bottom,
    Center,
    Top,
}

impl Default for BannerPosition {
    fn default() -> Self {
        Self::Bottom
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BannerItem {
    pub id: String,
    pub left_title: String,
    pub right_heading: String,
    pub right_subtext: String,
    pub badge_text: String,
    pub logo_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BannerConfig {
    pub visible: bool,
    pub items: Vec<BannerItem>,
    pub active_item_id: Option<String>,
    pub layout_variant: BannerLayoutVariant,
    pub animation: BannerAnimation,
    pub position: BannerPosition,
    pub bottom_offset_px: f64,
    pub horizontal_margin_px: f64,
    pub height_px: f64,
    pub offset_x: f64,
    pub offset_y: f64,
    pub scale: f64,
    pub logo_size_px: f64,
    pub show_logo: bool,
    pub logo_shape: LogoShape,
    pub left_font_size_px: f64,
    pub right_heading_font_size_px: f64,
    pub right_subtext_font_size_px: f64,
    pub left_font_weight: f64,
    pub right_font_weight: f64,
    pub show_badge: bool,
    pub show_divider_line: bool,
    pub padding_x: f64,
    pub padding_y: f64,
    pub style: LayerStyleOverride,
}

impl Default for BannerConfig {
    fn default() -> Self {
        let mut style = LayerStyleOverride::default();
        style.use_custom_colors = true;
        style.bg_primary = "#ef0000".into();
        style.bg_secondary = "#ef0000".into();
        style.bg_opacity = 1.0;
        style.backdrop_blur_px = 0.0;
        style.border_color = "#ffffff".into();
        style.border_opacity = 0.0;
        style.border_width_px = 0.0;
        style.border_radius_px = 0.0;
        style.accent_primary = "#ef0000".into();
        style.accent_secondary = "#ffffff".into();
        style.badge_bg = "#ffffff".into();
        style.badge_text = "#ef0000".into();
        style.text_primary = "#ffffff".into();
        style.text_secondary = "#ffffff".into();
        style.accent_glow = false;
        style.text_shadow = false;
        style.enable_sheen = false;
        style.tamil_font_family = "Noto Sans Tamil".into();

        Self {
            visible: false,
            items: vec![
                BannerItem {
                    id: "b1".into(),
                    left_title: "ஜெபவேளை".into(),
                    right_heading: "தொடர்புக்கு:".into(),
                    right_subtext: "+91 9344453277".into(),
                    badge_text: "".into(),
                    logo_id: "berachah-default".into(),
                },
                BannerItem {
                    id: "b2".into(),
                    left_title: "ஆராதனை நேரம்".into(),
                    right_heading: "ஞாயிறு காலை".into(),
                    right_subtext: "9:00 AM • Live".into(),
                    badge_text: "WORSHIP".into(),
                    logo_id: "berachah-default".into(),
                },
                BannerItem {
                    id: "b3".into(),
                    left_title: "PRAYER LINE".into(),
                    right_heading: "CALL OR WHATSAPP".into(),
                    right_subtext: "+91 93444 53277".into(),
                    badge_text: "24×7".into(),
                    logo_id: "berachah-default".into(),
                },
            ],
            active_item_id: Some("b1".into()),
            layout_variant: BannerLayoutVariant::CenterLogoSolid,
            animation: BannerAnimation::SlideUp,
            position: BannerPosition::Bottom,
            bottom_offset_px: 185.0,
            horizontal_margin_px: 0.0,
            height_px: 210.0,
            offset_x: 0.0,
            offset_y: 0.0,
            scale: 1.0,
            logo_size_px: 168.0,
            show_logo: true,
            logo_shape: LogoShape::Circle,
            left_font_size_px: 82.0,
            right_heading_font_size_px: 66.0,
            right_subtext_font_size_px: 58.0,
            left_font_weight: 800.0,
            right_font_weight: 800.0,
            show_badge: false,
            show_divider_line: false,
            padding_x: 48.0,
            padding_y: 20.0,
            style,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SceneLockedMap {
    pub ticker: bool,
    pub lower_third: bool,
    pub contact: bool,
    pub banner: bool,
}

impl Default for SceneLockedMap {
    fn default() -> Self {
        Self {
            ticker: false,
            lower_third: false,
            contact: false,
            banner: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SceneLayoutConfig {
    pub order: Vec<String>,
    pub locked: SceneLockedMap,
}

impl Default for SceneLayoutConfig {
    fn default() -> Self {
        Self {
            order: vec!["banner".into(), "ticker".into(), "contact".into(), "lowerThird".into()],
            locked: SceneLockedMap::default(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LayerPresetKind {
    Ticker,
    LowerThird,
    Contact,
    Banner,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayerPreset {
    pub id: String,
    pub layer: LayerPresetKind,
    pub name: String,
    pub description: String,
    #[serde(default)]
    pub is_builtin: bool,
    pub patch: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ActiveLayerPresets {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ticker: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lower_third: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub contact: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub banner: Option<String>,
}

impl Default for ActiveLayerPresets {
    fn default() -> Self {
        Self {
            ticker: Some("ticker_berachah_navy".into()),
            lower_third: Some("lt_berachah_card".into()),
            contact: Some("contact_brand_ribbon".into()),
            banner: Some("banner_berachah_red_exact".into()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioState {
    pub active_preset_id: String,
    #[serde(default)]
    pub active_layer_presets: ActiveLayerPresets,
    pub theme: OverlayThemeStyle,
    pub ticker: TickerConfig,
    pub lower_third: LowerThirdConfig,
    pub contact: ContactConfig,
    #[serde(default)]
    pub banner: BannerConfig,
    #[serde(default)]
    pub scene: SceneLayoutConfig,
    pub logos: Vec<LogoAsset>,
    #[serde(default)]
    pub custom_fonts: Vec<FontAsset>,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerUrls {
    pub local_base: String,
    pub lan_base: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerSnapshotMessage {
    pub r#type: String,
    pub server_now_ms: i64,
    pub state: StudioState,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub presets: Option<Vec<OverlayPreset>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub layer_presets: Option<Vec<LayerPreset>>,
    pub urls: ServerUrls,
}
