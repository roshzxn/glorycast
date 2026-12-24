use serde_json::{Value, json};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::models::{
    ActiveLayerPresets, BannerConfig, ContactConfig, LayerPreset, LayerPresetKind,
    LayerStyleOverride, LogoAsset, LowerThirdConfig, OverlayPreset, OverlayThemeStyle,
    SceneLayoutConfig, StudioState, TickerConfig,
};

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn merge_json_objects(target: &mut Value, patch: Value) {
    if let (Value::Object(t_map), Value::Object(p_map)) = (target, patch) {
        for (k, v) in p_map {
            match (t_map.get_mut(&k), v) {
                (Some(existing), p_val @ Value::Object(_)) if existing.is_object() => {
                    merge_json_objects(existing, p_val);
                }
                (_, p_val) => {
                    t_map.insert(k, p_val);
                }
            }
        }
    }
}

pub fn normalize_theme(mut t: OverlayThemeStyle) -> OverlayThemeStyle {
    let def = OverlayThemeStyle::default();
    if t.bg_primary.trim().is_empty() {
        t.bg_primary = def.bg_primary;
    }
    if t.bg_secondary.trim().is_empty() {
        t.bg_secondary = def.bg_secondary;
    }
    t.bg_opacity = t.bg_opacity.clamp(0.0, 1.0);
    t.backdrop_blur_px = t.backdrop_blur_px.clamp(0.0, 36.0);
    if t.border_color.trim().is_empty() {
        t.border_color = def.border_color;
    }
    t.border_opacity = t.border_opacity.clamp(0.0, 1.0);
    t.border_width_px = t.border_width_px.clamp(0.0, 6.0);
    t.border_radius_px = t.border_radius_px.clamp(0.0, 36.0);
    if t.accent_primary.trim().is_empty() {
        t.accent_primary = def.accent_primary;
    }
    if t.accent_secondary.trim().is_empty() {
        t.accent_secondary = def.accent_secondary;
    }
    if t.badge_bg.trim().is_empty() {
        t.badge_bg = def.badge_bg;
    }
    if t.badge_text.trim().is_empty() {
        t.badge_text = def.badge_text;
    }
    if t.text_primary.trim().is_empty() {
        t.text_primary = def.text_primary;
    }
    if t.text_secondary.trim().is_empty() {
        t.text_secondary = def.text_secondary;
    }
    if t.primary_font.trim().is_empty() {
        t.primary_font = def.primary_font;
    }
    if t.tamil_font.trim().is_empty() {
        t.tamil_font = def.tamil_font;
    }
    t
}

pub fn normalize_layer_style(mut s: LayerStyleOverride) -> LayerStyleOverride {
    let def = LayerStyleOverride::default();
    if s.bg_primary.trim().is_empty() {
        s.bg_primary = def.bg_primary;
    }
    if s.bg_secondary.trim().is_empty() {
        s.bg_secondary = def.bg_secondary;
    }
    s.bg_opacity = s.bg_opacity.clamp(0.0, 1.0);
    s.backdrop_blur_px = s.backdrop_blur_px.clamp(0.0, 36.0);
    if s.border_color.trim().is_empty() {
        s.border_color = def.border_color;
    }
    s.border_opacity = s.border_opacity.clamp(0.0, 1.0);
    s.border_width_px = s.border_width_px.clamp(0.0, 6.0);
    s.border_radius_px = s.border_radius_px.clamp(-1.0, 999.0);
    if s.accent_primary.trim().is_empty() {
        s.accent_primary = def.accent_primary;
    }
    if s.accent_secondary.trim().is_empty() {
        s.accent_secondary = def.accent_secondary;
    }
    if s.badge_bg.trim().is_empty() {
        s.badge_bg = def.badge_bg;
    }
    if s.badge_text.trim().is_empty() {
        s.badge_text = def.badge_text;
    }
    if s.text_primary.trim().is_empty() {
        s.text_primary = def.text_primary;
    }
    if s.text_secondary.trim().is_empty() {
        s.text_secondary = def.text_secondary;
    }
    s.font_family = s.font_family.trim().to_string();
    s.tamil_font_family = s.tamil_font_family.trim().to_string();
    s
}

pub fn normalize_ticker(mut t: TickerConfig) -> TickerConfig {
    t.speed_px_per_sec = t.speed_px_per_sec.clamp(20.0, 300.0);
    t.height_px = t.height_px.clamp(34.0, 180.0);
    t.bottom_offset_px = t.bottom_offset_px.clamp(-40.0, 1020.0);
    t.horizontal_margin_px = t.horizontal_margin_px.clamp(0.0, 760.0);
    t.offset_x = t.offset_x.clamp(-1920.0, 1920.0);
    t.scale = t.scale.clamp(0.25, 2.5);
    t.font_size_px = t.font_size_px.clamp(14.0, 42.0);
    t.font_weight = t.font_weight.clamp(400.0, 900.0);
    t.item_gap_px = t.item_gap_px.clamp(12.0, 96.0);
    t.edge_fade_px = t.edge_fade_px.clamp(0.0, 80.0);
    t.style = normalize_layer_style(t.style);
    t
}

pub fn normalize_scene(mut scene: SceneLayoutConfig) -> SceneLayoutConfig {
    let defaults = ["banner", "ticker", "contact", "lowerThird"];
    let mut order: Vec<String> = Vec::new();
    for id in scene.order {
        if defaults.contains(&id.as_str()) && !order.contains(&id) {
            order.push(id);
        }
    }
    for id in defaults {
        let s = id.to_string();
        if !order.contains(&s) {
            order.push(s);
        }
    }
    scene.order = order;
    scene
}

pub fn normalize_banner(mut b: BannerConfig) -> BannerConfig {
    b.bottom_offset_px = b.bottom_offset_px.clamp(-100.0, 1000.0);
    b.horizontal_margin_px = b.horizontal_margin_px.clamp(0.0, 640.0);
    b.height_px = b.height_px.clamp(80.0, 460.0);
    b.offset_x = b.offset_x.clamp(-1920.0, 1920.0);
    b.offset_y = b.offset_y.clamp(-1080.0, 1080.0);
    b.scale = b.scale.clamp(0.25, 2.5);
    b.logo_size_px = b.logo_size_px.clamp(48.0, 260.0);
    b.left_font_size_px = b.left_font_size_px.clamp(20.0, 130.0);
    b.right_heading_font_size_px = b.right_heading_font_size_px.clamp(16.0, 110.0);
    b.right_subtext_font_size_px = b.right_subtext_font_size_px.clamp(16.0, 100.0);
    b.left_font_weight = b.left_font_weight.clamp(400.0, 900.0);
    b.right_font_weight = b.right_font_weight.clamp(400.0, 900.0);
    b.padding_x = b.padding_x.clamp(8.0, 160.0);
    b.padding_y = b.padding_y.clamp(4.0, 80.0);
    b.style = normalize_layer_style(b.style);
    b
}

pub fn normalize_lower_third(mut lt: LowerThirdConfig) -> LowerThirdConfig {
    lt.auto_hide_sec = lt.auto_hide_sec.clamp(0.0, 120.0);
    lt.in_duration_ms = lt.in_duration_ms.clamp(350.0, 3000.0);
    lt.out_duration_ms = lt.out_duration_ms.clamp(350.0, 3000.0);
    lt.logo_size_px = lt.logo_size_px.clamp(40.0, 200.0);
    lt.name_font_size_px = lt.name_font_size_px.clamp(20.0, 110.0);
    lt.role_font_size_px = lt.role_font_size_px.clamp(12.0, 84.0);
    lt.badge_font_size_px = lt.badge_font_size_px.clamp(10.0, 72.0);
    lt.name_font_family = lt.name_font_family.trim().to_string();
    lt.role_font_family = lt.role_font_family.trim().to_string();
    lt.name_font_weight = lt.name_font_weight.clamp(300.0, 900.0);
    lt.role_font_weight = lt.role_font_weight.clamp(300.0, 900.0);
    lt.name_letter_spacing_px = lt.name_letter_spacing_px.clamp(-2.0, 14.0);
    lt.role_letter_spacing_px = lt.role_letter_spacing_px.clamp(-1.0, 14.0);
    lt.text_gap_px = lt.text_gap_px.clamp(0.0, 18.0);
    lt.accent_bar_width_px = lt.accent_bar_width_px.clamp(2.0, 16.0);
    lt.badge_radius_px = lt.badge_radius_px.clamp(0.0, 999.0);
    lt.shadow_depth_px = lt.shadow_depth_px.clamp(0.0, 24.0);
    lt.padding_x = lt.padding_x.clamp(8.0, 160.0);
    lt.padding_y = lt.padding_y.clamp(4.0, 72.0);
    lt.offset_x = lt.offset_x.clamp(-1920.0, 1920.0);
    lt.offset_y = lt.offset_y.clamp(-1080.0, 1080.0);
    lt.scale = lt.scale.clamp(0.25, 2.5);
    lt.style = normalize_layer_style(lt.style);
    lt
}

pub fn normalize_contact(mut c: ContactConfig) -> ContactConfig {
    c.r#loop = false;
    c.in_duration_ms = c.in_duration_ms.clamp(400.0, 4000.0);
    c.hold_duration_ms = c.hold_duration_ms.clamp(1000.0, 60000.0);
    c.out_duration_ms = c.out_duration_ms.clamp(400.0, 4000.0);
    c.offset_x = c.offset_x.clamp(-1920.0, 1920.0);
    c.offset_y = c.offset_y.clamp(-1080.0, 1080.0);
    c.scale = c.scale.clamp(0.25, 2.5);
    c.style.layer = normalize_layer_style(c.style.layer);
    c.style.label_font_size_px = c.style.label_font_size_px.clamp(10.0, 110.0);
    c.style.number_font_size_px = c.style.number_font_size_px.clamp(20.0, 96.0);
    c.style.sub_text_font_size_px = c.style.sub_text_font_size_px.clamp(11.0, 84.0);
    c.style.letter_spacing_px = c.style.letter_spacing_px.clamp(0.0, 6.0);
    c.style.padding_x = c.style.padding_x.clamp(8.0, 160.0);
    c.style.padding_y = c.style.padding_y.clamp(4.0, 72.0);
    c.style.icon_size_px = c.style.icon_size_px.clamp(38.0, 200.0);
    c
}

pub fn normalize_state(mut s: StudioState) -> StudioState {
    s.theme = normalize_theme(s.theme);
    s.ticker = normalize_ticker(s.ticker);
    s.lower_third = normalize_lower_third(s.lower_third);
    s.contact = normalize_contact(s.contact);
    s.banner = normalize_banner(s.banner);
    s.scene = normalize_scene(s.scene);
    let builtin_logo = LogoAsset {
        id: "berachah-default".into(),
        name: "Berachah Christian Assembly".into(),
        url: "/assets/berachah-logo.png".into(),
        builtin: true,
    };
    let custom_logos: Vec<LogoAsset> = s
        .logos
        .into_iter()
        .filter(|l| l.id != "berachah-default")
        .collect();
    let mut all_logos = vec![builtin_logo];
    all_logos.extend(custom_logos);
    s.logos = all_logos;
    s.updated_at_ms = now_ms();
    s
}

pub fn builtin_presets() -> Vec<OverlayPreset> {
    vec![
        OverlayPreset {
            id: "berachah_brand".into(),
            name: "Berachah Brand Signature".into(),
            description: "Deep Sanctuary Navy, Crimson Red & Gold matching your Berachah circular emblem".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#081936".into(),
                bg_secondary: "#102854".into(),
                bg_opacity: 0.93,
                backdrop_blur_px: 14.0,
                border_color: "#f8fafc".into(),
                border_opacity: 0.16,
                border_width_px: 1.0,
                border_radius_px: 18.0,
                accent_primary: "#C4161A".into(),
                accent_secondary: "#F59E0B".into(),
                accent_glow: true,
                badge_bg: "#C4161A".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#e2e8f0".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":62,"bottomOffsetPx":16,"horizontalMarginPx":28,"entranceAnim":"slide_up","separator":"cross","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"layoutVariant":"berachah_card","animation":"anchor_unfold","logoShape":"circle","logoGlow":true,"logoEntrance":"spin_settle","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"brand_ribbon","position":"bottom_right"})),
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "obsidian_glass".into(),
            name: "Obsidian Broadcast Glass".into(),
            description: "Sleek obsidian glass chassis with emerald-cyan luminous spine & scan reveal".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#070b14".into(),
                bg_secondary: "#0e172a".into(),
                bg_opacity: 0.94,
                backdrop_blur_px: 18.0,
                border_color: "#34d399".into(),
                border_opacity: 0.28,
                border_width_px: 1.0,
                border_radius_px: 20.0,
                accent_primary: "#10b981".into(),
                accent_secondary: "#22d3ee".into(),
                accent_glow: true,
                badge_bg: "#059669".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#f8fafc".into(),
                text_secondary: "#a7f3d0".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":60,"bottomOffsetPx":18,"horizontalMarginPx":32,"entranceAnim":"curtain_wipe","separator":"diamond","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"animation":"anchor_unfold","logoShape":"circle","logoGlow":true,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"obsidian_scan","position":"bottom_right"})),
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "royal_sanctuary_gold".into(),
            name: "Royal Sanctuary Gold".into(),
            description: "Warm espresso-midnight gradient with radiant gold highlights for Sunday Worship".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#0f172a".into(),
                bg_secondary: "#291a09".into(),
                bg_opacity: 0.93,
                backdrop_blur_px: 12.0,
                border_color: "#fbbf24".into(),
                border_opacity: 0.34,
                border_width_px: 1.0,
                border_radius_px: 16.0,
                accent_primary: "#fbbf24".into(),
                accent_secondary: "#f59e0b".into(),
                accent_glow: true,
                badge_bg: "#fbbf24".into(),
                badge_text: "#1c1103".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#fde68a".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":62,"bottomOffsetPx":16,"horizontalMarginPx":28,"entranceAnim":"expand_center","separator":"cross","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"animation":"split_ribbon","logoShape":"circle","logoGlow":true,"logoEntrance":"spin_settle","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"glass_pop","position":"bottom_center"})),
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "festive_revival".into(),
            name: "Festive / Special Meeting".into(),
            description: "Royal violet & ruby-crimson gradient with gold accents for conventions & special services".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#1d0e38".into(),
                bg_secondary: "#4b0a20".into(),
                bg_opacity: 0.92,
                backdrop_blur_px: 16.0,
                border_color: "#facc15".into(),
                border_opacity: 0.32,
                border_width_px: 1.0,
                border_radius_px: 20.0,
                accent_primary: "#e11d48".into(),
                accent_secondary: "#facc15".into(),
                accent_glow: true,
                badge_bg: "#facc15".into(),
                badge_text: "#230815".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#fde047".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":64,"bottomOffsetPx":14,"horizontalMarginPx":24,"entranceAnim":"slide_up","separator":"diamond","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"animation":"glass_rise","logoShape":"circle","logoGlow":true,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"brand_ribbon","position":"bottom_right"})),
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "daylight_pearl".into(),
            name: "Clean Pearl Minimal".into(),
            description: "Bright frosted alabaster cards with navy ink & crimson accent for daytime cameras".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#f8fafc".into(),
                bg_secondary: "#e2e8f0".into(),
                bg_opacity: 0.92,
                backdrop_blur_px: 14.0,
                border_color: "#0f172a".into(),
                border_opacity: 0.14,
                border_width_px: 1.0,
                border_radius_px: 16.0,
                accent_primary: "#C4161A".into(),
                accent_secondary: "#0B2E59".into(),
                accent_glow: false,
                badge_bg: "#0B2E59".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#0f172a".into(),
                text_secondary: "#1e3a8a".into(),
                text_shadow: false,
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":58,"bottomOffsetPx":16,"horizontalMarginPx":32,"entranceAnim":"fade","separator":"dot","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"animation":"slide_wipe","logoShape":"circle","logoGlow":false,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"minimal_slide","position":"bottom_right"})),
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "news_ticker_pro".into(),
            name: "TV Broadcast Pro".into(),
            description: "Full-width edge-to-edge lower crawl with bold sharp-corner newsroom plates".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#091326".into(),
                bg_secondary: "#111c36".into(),
                bg_opacity: 0.96,
                backdrop_blur_px: 8.0,
                border_color: "#C4161A".into(),
                border_opacity: 0.45,
                border_width_px: 1.0,
                border_radius_px: 6.0,
                accent_primary: "#C4161A".into(),
                accent_secondary: "#38bdf8".into(),
                accent_glow: false,
                badge_bg: "#C4161A".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#cbd5e1".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":58,"bottomOffsetPx":0,"horizontalMarginPx":0,"entranceAnim":"slide_up","separator":"bar","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"animation":"slide_wipe","logoShape":"rounded_square","logoGlow":false,"logoEntrance":"fade","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"brand_ribbon","position":"bottom_right"})),
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "sapphire_broadcast".into(),
            name: "Sapphire Broadcast Studio".into(),
            description: "Midnight slate chassis with electric sky-blue anchor spine & clean cyan accents".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#060e1f".into(),
                bg_secondary: "#0c1b3a".into(),
                bg_opacity: 0.93,
                backdrop_blur_px: 14.0,
                border_color: "#38bdf8".into(),
                border_opacity: 0.28,
                border_width_px: 1.0,
                border_radius_px: 16.0,
                accent_primary: "#0284c7".into(),
                accent_secondary: "#38bdf8".into(),
                accent_glow: true,
                badge_bg: "#0284c7".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#bae6fd".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":60,"bottomOffsetPx":16,"horizontalMarginPx":28,"entranceAnim":"curtain_wipe","separator":"diamond","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"animation":"anchor_unfold","logoShape":"circle","logoGlow":true,"logoEntrance":"spin_settle","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"obsidian_scan","position":"bottom_right"})),
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "emerald_grace".into(),
            name: "Emerald Grace Sanctuary".into(),
            description: "Deep forest obsidian with mint-emerald highlights & warm ivory subtitles".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#051614".into(),
                bg_secondary: "#0a2a24".into(),
                bg_opacity: 0.93,
                backdrop_blur_px: 14.0,
                border_color: "#34d399".into(),
                border_opacity: 0.26,
                border_width_px: 1.0,
                border_radius_px: 18.0,
                accent_primary: "#10b981".into(),
                accent_secondary: "#fde68a".into(),
                accent_glow: true,
                badge_bg: "#059669".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#d1fae5".into(),
                primary_font: "Lato".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":62,"bottomOffsetPx":16,"horizontalMarginPx":28,"entranceAnim":"slide_up","separator":"cross","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"animation":"glass_rise","logoShape":"circle","logoGlow":true,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"glass_pop","position":"bottom_right"})),
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "tamil_heritage_crimson".into(),
            name: "Tamil Heritage Crimson".into(),
            description: "Rich burgundy-maroon plates with temple gold highlights & serif Tamil typography".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#220810".into(),
                bg_secondary: "#3b0d1b".into(),
                bg_opacity: 0.94,
                backdrop_blur_px: 12.0,
                border_color: "#fbbf24".into(),
                border_opacity: 0.34,
                border_width_px: 1.0,
                border_radius_px: 14.0,
                accent_primary: "#be123c".into(),
                accent_secondary: "#fbbf24".into(),
                accent_glow: true,
                badge_bg: "#fbbf24".into(),
                badge_text: "#23070f".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#fde68a".into(),
                primary_font: "Lato".into(),
                tamil_font: "Noto Serif Tamil".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":64,"bottomOffsetPx":14,"horizontalMarginPx":24,"entranceAnim":"slide_up","separator":"cross","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"animation":"split_ribbon","logoShape":"circle","logoGlow":true,"logoEntrance":"spin_settle","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"brand_ribbon","position":"bottom_right"})),
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "youth_neon_pulse".into(),
            name: "Youth Night & Worship".into(),
            description: "Vibrant indigo-violet gradient with magenta & electric cyan accents".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#0d0b26".into(),
                bg_secondary: "#1e1b4b".into(),
                bg_opacity: 0.91,
                backdrop_blur_px: 16.0,
                border_color: "#ec4899".into(),
                border_opacity: 0.32,
                border_width_px: 1.0,
                border_radius_px: 20.0,
                accent_primary: "#ec4899".into(),
                accent_secondary: "#22d3ee".into(),
                accent_glow: true,
                badge_bg: "#ec4899".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#a5f3fc".into(),
                primary_font: "Inter Display".into(),
                tamil_font: "Pavanam".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":60,"bottomOffsetPx":16,"horizontalMarginPx":28,"entranceAnim":"expand_center","separator":"diamond","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"animation":"anchor_unfold","logoShape":"circle","logoGlow":true,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"obsidian_scan","position":"top_center"})),
            contact_style_patch: Some(json!({"layoutVariant":"compact_pill","borderRadiusPx":999,"paddingX":24,"paddingY":10,"iconSizePx":46,"iconShape":"circle"})),
        },
        OverlayPreset {
            id: "warm_olive_acoustic".into(),
            name: "Acoustic & Choir Warmth".into(),
            description: "Warm charcoal-espresso frosted glass with soft amber-copper rim glow".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#14110f".into(),
                bg_secondary: "#261f1a".into(),
                bg_opacity: 0.90,
                backdrop_blur_px: 16.0,
                border_color: "#f59e0b".into(),
                border_opacity: 0.24,
                border_width_px: 1.0,
                border_radius_px: 18.0,
                accent_primary: "#d97706".into(),
                accent_secondary: "#fbbf24".into(),
                accent_glow: true,
                badge_bg: "#d97706".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#fffbeb".into(),
                text_secondary: "#fde68a".into(),
                primary_font: "Lato".into(),
                tamil_font: "Meera Inimai".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":58,"bottomOffsetPx":18,"horizontalMarginPx":36,"entranceAnim":"fade","separator":"dot","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"animation":"cinema_fade","logoShape":"circle","logoGlow":false,"logoEntrance":"fade","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"minimal_slide","position":"bottom_right"})),
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "top_pill_minimal".into(),
            name: "Modern Center Pill Stream".into(),
            description: "Translucent obsidian blur with centered Top-Center Contact capsule pill".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#09111e".into(),
                bg_secondary: "#0f172a".into(),
                bg_opacity: 0.84,
                backdrop_blur_px: 20.0,
                border_color: "#ffffff".into(),
                border_opacity: 0.18,
                border_width_px: 1.0,
                border_radius_px: 22.0,
                accent_primary: "#C4161A".into(),
                accent_secondary: "#38bdf8".into(),
                accent_glow: true,
                badge_bg: "#C4161A".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#e2e8f0".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: Some(json!({"heightPx":58,"bottomOffsetPx":16,"horizontalMarginPx":32,"entranceAnim":"slide_up","separator":"dot","showBadge":true,"showLogoInBadge":true})),
            lower_third_patch: Some(json!({"animation":"glass_rise","logoShape":"circle","logoGlow":true,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: Some(json!({"animation":"glass_pop","position":"top_center"})),
            contact_style_patch: Some(json!({"layoutVariant":"compact_pill","borderRadiusPx":999,"paddingX":24,"paddingY":11,"iconSizePx":48,"iconShape":"circle"})),
        },
        OverlayPreset {
            id: "mixkit_minimal_split".into(),
            name: "Mixkit Minimal Line Split".into(),
            description: "Ultra-lightweight transparent typography with crisp expanding divider line".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#060b16".into(),
                bg_secondary: "#0f172a".into(),
                bg_opacity: 0.88,
                backdrop_blur_px: 0.0,
                border_color: "#38bdf8".into(),
                border_opacity: 0.4,
                border_width_px: 1.0,
                border_radius_px: 8.0,
                accent_primary: "#0ea5e9".into(),
                accent_secondary: "#38bdf8".into(),
                accent_glow: true,
                badge_bg: "#0ea5e9".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#e2e8f0".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: None,
            lower_third_patch: Some(json!({"layoutVariant":"minimal_split","animation":"slide_wipe","logoShape":"circle","logoGlow":false,"logoEntrance":"fade","position":"bottom_left"})),
            contact_patch: None,
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "mixkit_editorial_boxes".into(),
            name: "Mixkit Editorial Boxes".into(),
            description: "Crisp stepped white headline box & vibrant accent subtitle block".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#0f172a".into(),
                bg_secondary: "#1e293b".into(),
                bg_opacity: 0.96,
                backdrop_blur_px: 0.0,
                border_color: "#ffffff".into(),
                border_opacity: 0.2,
                border_width_px: 1.0,
                border_radius_px: 4.0,
                accent_primary: "#06b6d4".into(),
                accent_secondary: "#22d3ee".into(),
                accent_glow: false,
                badge_bg: "#C4161A".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#0f172a".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: None,
            lower_third_patch: Some(json!({"layoutVariant":"editorial_boxes","animation":"slide_wipe","logoShape":"rounded_square","logoGlow":false,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: None,
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "mixkit_diagonal_broadcast".into(),
            name: "Mixkit Diagonal Ribbon".into(),
            description: "Slanted crimson & midnight sports/news ribbon with crisp upright text".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#091326".into(),
                bg_secondary: "#162447".into(),
                bg_opacity: 0.95,
                backdrop_blur_px: 0.0,
                border_color: "#f43f5e".into(),
                border_opacity: 0.5,
                border_width_px: 1.0,
                border_radius_px: 6.0,
                accent_primary: "#e11d48".into(),
                accent_secondary: "#fbbf24".into(),
                accent_glow: true,
                badge_bg: "#e11d48".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#f8fafc".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: None,
            lower_third_patch: Some(json!({"layoutVariant":"diagonal_slash","animation":"split_ribbon","logoShape":"circle","logoGlow":true,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: None,
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "mixkit_golden_worship".into(),
            name: "Mixkit Royal Gold Worship".into(),
            description: "Centered luminous gold dividers & sanctuary serif polish for lyrics & speakers".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#0b0f19".into(),
                bg_secondary: "#1e1608".into(),
                bg_opacity: 0.84,
                backdrop_blur_px: 0.0,
                border_color: "#fbbf24".into(),
                border_opacity: 0.45,
                border_width_px: 1.0,
                border_radius_px: 12.0,
                accent_primary: "#d97706".into(),
                accent_secondary: "#fde047".into(),
                accent_glow: true,
                badge_bg: "#fbbf24".into(),
                badge_text: "#1c1103".into(),
                text_primary: "#fffbeb".into(),
                text_secondary: "#fde68a".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: None,
            lower_third_patch: Some(json!({"layoutVariant":"golden_ornamental","animation":"cinema_fade","logoShape":"none","logoGlow":false,"logoEntrance":"fade","position":"bottom_center"})),
            contact_patch: None,
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "mixkit_racing_hud".into(),
            name: "Mixkit Data HUD Cyber".into(),
            description: "Chamfered geometric HUD plate with split neon brackets & tracked tag".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#070b14".into(),
                bg_secondary: "#111827".into(),
                bg_opacity: 0.92,
                backdrop_blur_px: 0.0,
                border_color: "#a855f7".into(),
                border_opacity: 0.5,
                border_width_px: 2.0,
                border_radius_px: 6.0,
                accent_primary: "#a855f7".into(),
                accent_secondary: "#22d3ee".into(),
                accent_glow: true,
                badge_bg: "#9333ea".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#f8fafc".into(),
                text_secondary: "#a5f3fc".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: None,
            lower_third_patch: Some(json!({"layoutVariant":"racing_cyber","animation":"anchor_unfold","logoShape":"rounded_square","logoGlow":true,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: None,
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "mixkit_newspaper_press".into(),
            name: "Mixkit Newspaper Masthead".into(),
            description: "High-contrast editorial headline rule with uppercase newsroom deck".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#f8fafc".into(),
                bg_secondary: "#e2e8f0".into(),
                bg_opacity: 0.98,
                backdrop_blur_px: 0.0,
                border_color: "#0f172a".into(),
                border_opacity: 0.9,
                border_width_px: 2.0,
                border_radius_px: 2.0,
                accent_primary: "#b91c1c".into(),
                accent_secondary: "#0f172a".into(),
                accent_glow: false,
                badge_bg: "#b91c1c".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#091326".into(),
                text_secondary: "#334155".into(),
                text_shadow: false,
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: None,
            lower_third_patch: Some(json!({"layoutVariant":"newspaper_headline","animation":"curtain_reveal","logoShape":"rounded_square","logoGlow":false,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: None,
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "mixkit_glass_capsule".into(),
            name: "Mixkit Floating Pill Capsule".into(),
            description: "Smooth rounded capsule pill with elastic bounce entrance".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#091224".into(),
                bg_secondary: "#13294b".into(),
                bg_opacity: 0.9,
                backdrop_blur_px: 12.0,
                border_color: "#38bdf8".into(),
                border_opacity: 0.35,
                border_width_px: 1.5,
                border_radius_px: 999.0,
                accent_primary: "#0284c7".into(),
                accent_secondary: "#38bdf8".into(),
                accent_glow: true,
                badge_bg: "#0284c7".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#bae6fd".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: None,
            lower_third_patch: Some(json!({"layoutVariant":"glass_pill_capsule","animation":"elastic_pop","logoShape":"circle","logoGlow":true,"logoEntrance":"spin_settle","position":"bottom_left"})),
            contact_patch: None,
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "mixkit_sidebar_kinetic".into(),
            name: "Mixkit Sidebar Kinetic".into(),
            description: "Vertical pillar with stepped kinetic drawer animation".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#0a1020".into(),
                bg_secondary: "#172554".into(),
                bg_opacity: 0.93,
                backdrop_blur_px: 0.0,
                border_color: "#60a5fa".into(),
                border_opacity: 0.28,
                border_width_px: 1.0,
                border_radius_px: 8.0,
                accent_primary: "#2563eb".into(),
                accent_secondary: "#f59e0b".into(),
                accent_glow: true,
                badge_bg: "#f59e0b".into(),
                badge_text: "#0f172a".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#e2e8f0".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: None,
            lower_third_patch: Some(json!({"layoutVariant":"sidebar_drawer","animation":"kinetic_split","logoShape":"circle","logoGlow":true,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: None,
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "mixkit_liquid_ribbon".into(),
            name: "Mixkit Layered Ribbon Tag".into(),
            description: "Multi-tiered broadcast plate with overlapping badge flag & 3D flip".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#110a24".into(),
                bg_secondary: "#241046".into(),
                bg_opacity: 0.94,
                backdrop_blur_px: 0.0,
                border_color: "#c084fc".into(),
                border_opacity: 0.4,
                border_width_px: 1.0,
                border_radius_px: 10.0,
                accent_primary: "#9333ea".into(),
                accent_secondary: "#f472b6".into(),
                accent_glow: true,
                badge_bg: "#db2777".into(),
                badge_text: "#ffffff".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#f3e8ff".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: None,
            lower_third_patch: Some(json!({"layoutVariant":"liquid_ribbon_tag","animation":"flip_unfold","logoShape":"circle","logoGlow":true,"logoEntrance":"spin_settle","position":"bottom_left"})),
            contact_patch: None,
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "christmas_candlelight_crimson".into(),
            name: "Christmas Candlelight Red & Gold".into(),
            description: "Warm holly crimson with glowing candlelight gold trim & ornamental lower-third".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#7f1d1d".into(),
                bg_secondary: "#991b1b".into(),
                bg_opacity: 0.96,
                backdrop_blur_px: 12.0,
                border_color: "#fbbf24".into(),
                border_opacity: 0.65,
                border_width_px: 2.0,
                border_radius_px: 14.0,
                accent_primary: "#dc2626".into(),
                accent_secondary: "#fbbf24".into(),
                accent_glow: true,
                badge_bg: "#fbbf24".into(),
                badge_text: "#450a0a".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#fde68a".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: None,
            lower_third_patch: Some(json!({"layoutVariant":"golden_ornamental","animation":"curtain_reveal","logoShape":"circle","logoGlow":true,"logoEntrance":"spin_settle","position":"bottom_left"})),
            contact_patch: None,
            contact_style_patch: None,
        },
        OverlayPreset {
            id: "christmas_bethlehem_emerald".into(),
            name: "Christmas Bethlehem Emerald & Snow".into(),
            description: "Evergreen pine emerald frosted glass with champagne gold trim & snow-white text".into(),
            is_builtin: true,
            theme: normalize_theme(OverlayThemeStyle {
                bg_primary: "#042f2e".into(),
                bg_secondary: "#065f46".into(),
                bg_opacity: 0.94,
                backdrop_blur_px: 14.0,
                border_color: "#fbbf24".into(),
                border_opacity: 0.55,
                border_width_px: 1.5,
                border_radius_px: 16.0,
                accent_primary: "#10b981".into(),
                accent_secondary: "#fbbf24".into(),
                accent_glow: true,
                badge_bg: "#fbbf24".into(),
                badge_text: "#042f2e".into(),
                text_primary: "#ffffff".into(),
                text_secondary: "#fef3c7".into(),
                ..OverlayThemeStyle::default()
            }),
            ticker_patch: None,
            lower_third_patch: Some(json!({"layoutVariant":"liquid_ribbon_tag","animation":"elastic_pop","logoShape":"circle","logoGlow":true,"logoEntrance":"pop_scale","position":"bottom_left"})),
            contact_patch: None,
            contact_style_patch: None,
        },
    ]
}

pub fn create_initial_state() -> StudioState {
    let presets = builtin_presets();
    let default_preset = &presets[0];
    StudioState {
        active_preset_id: default_preset.id.clone(),
        active_layer_presets: ActiveLayerPresets::default(),
        theme: default_preset.theme.clone(),
        ticker: TickerConfig::default(),
        lower_third: LowerThirdConfig::default(),
        contact: ContactConfig::default(),
        banner: BannerConfig::default(),
        scene: SceneLayoutConfig::default(),
        logos: vec![LogoAsset {
            id: "berachah-default".into(),
            name: "Berachah Christian Assembly".into(),
            url: "/assets/berachah-logo.png".into(),
            builtin: true,
        }],
        custom_fonts: Vec::new(),
        updated_at_ms: now_ms(),
    }
}

pub fn apply_preset_to_state(state: &StudioState, preset: &OverlayPreset) -> StudioState {
    let mut ticker_val = serde_json::to_value(&state.ticker).unwrap_or_default();
    if let Some(patch) = &preset.ticker_patch {
        merge_json_objects(&mut ticker_val, patch.clone());
    }
    let ticker: TickerConfig = serde_json::from_value(ticker_val).unwrap_or_else(|_| state.ticker.clone());

    let mut lt_val = serde_json::to_value(&state.lower_third).unwrap_or_default();
    if let Some(patch) = &preset.lower_third_patch {
        merge_json_objects(&mut lt_val, patch.clone());
    }
    let lower_third: LowerThirdConfig =
        serde_json::from_value(lt_val).unwrap_or_else(|_| state.lower_third.clone());

    let mut contact_val = serde_json::to_value(&state.contact).unwrap_or_default();
    if let Some(patch) = &preset.contact_patch {
        merge_json_objects(&mut contact_val, patch.clone());
    }
    if let Some(style_obj) = contact_val.get_mut("style") {
        let mut reset = json!({
            "layoutVariant": "studio_card",
            "borderRadiusPx": -1
        });
        if let Some(sp) = &preset.contact_style_patch {
            merge_json_objects(&mut reset, sp.clone());
        }
        merge_json_objects(style_obj, reset);
    }
    let contact: ContactConfig =
        serde_json::from_value(contact_val).unwrap_or_else(|_| state.contact.clone());

    normalize_state(StudioState {
        active_preset_id: preset.id.clone(),
        active_layer_presets: state.active_layer_presets.clone(),
        theme: preset.theme.clone(),
        ticker,
        lower_third,
        contact,
        banner: state.banner.clone(),
        scene: state.scene.clone(),
        logos: state.logos.clone(),
        custom_fonts: state.custom_fonts.clone(),
        updated_at_ms: now_ms(),
    })
}

pub fn builtin_layer_presets() -> Vec<LayerPreset> {
    vec![
        // ---- TICKER ----
        LayerPreset {
            id: "ticker_berachah_navy".into(),
            layer: LayerPresetKind::Ticker,
            name: "Berachah Signature Bar".into(),
            description: "Deep navy glass bar with crimson LIVE badge, church emblem & gold cross separator".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 62, "bottomOffsetPx": 16, "horizontalMarginPx": 28, "offsetX": 0, "scale": 1,
                "fontSizePx": 24, "fontWeight": 600, "uppercase": false,
                "showBadge": true, "badgeText": "BERACHAH LIVE", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "cross", "entranceAnim": "slide_up",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#081936", "bgSecondary": "#102854", "bgOpacity": 0.93,
                    "backdropBlurPx": 14, "borderColor": "#f8fafc", "borderOpacity": 0.16, "borderWidthPx": 1, "borderRadiusPx": 16,
                    "accentPrimary": "#C4161A", "accentSecondary": "#F59E0B", "badgeBg": "#C4161A", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#dbeafe"
                }
            }),
        },
        LayerPreset {
            id: "ticker_breaking_crimson".into(),
            layer: LayerPresetKind::Ticker,
            name: "Crimson Broadcast Ribbon".into(),
            description: "Bold royal crimson & gold ribbon with uppercase crawl and curtain wipe".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 60, "bottomOffsetPx": 14, "horizontalMarginPx": 24, "offsetX": 0, "scale": 1,
                "fontSizePx": 23, "fontWeight": 700, "uppercase": true,
                "showBadge": true, "badgeText": "LIVE ANNOUNCEMENTS", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "diamond", "entranceAnim": "curtain_wipe",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#23070f", "bgSecondary": "#450a18", "bgOpacity": 0.94,
                    "backdropBlurPx": 12, "borderColor": "#fbbf24", "borderOpacity": 0.35, "borderWidthPx": 1, "borderRadiusPx": 12,
                    "accentPrimary": "#e11d48", "accentSecondary": "#fbbf24", "badgeBg": "#fbbf24", "badgeText": "#1e050b",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a"
                }
            }),
        },
        LayerPreset {
            id: "ticker_emerald_glass".into(),
            layer: LayerPresetKind::Ticker,
            name: "Emerald Sanctuary Strip".into(),
            description: "Deep forest glass blur with mint-emerald highlights and soft dot separators".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 58, "bottomOffsetPx": 18, "horizontalMarginPx": 36, "offsetX": 0, "scale": 1,
                "fontSizePx": 23, "fontWeight": 600, "uppercase": false,
                "showBadge": true, "badgeText": "WORSHIP LIVE", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "dot", "entranceAnim": "expand_center",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#041815", "bgSecondary": "#093028", "bgOpacity": 0.9,
                    "backdropBlurPx": 16, "borderColor": "#34d399", "borderOpacity": 0.3, "borderWidthPx": 1, "borderRadiusPx": 18,
                    "accentPrimary": "#10b981", "accentSecondary": "#fde68a", "badgeBg": "#059669", "badgeText": "#ffffff",
                    "textPrimary": "#ecfdf5", "textSecondary": "#a7f3d0"
                }
            }),
        },
        LayerPreset {
            id: "ticker_full_bleed_news".into(),
            layer: LayerPresetKind::Ticker,
            name: "Full-Bleed Edge Crawl".into(),
            description: "Edge-to-edge 1920px news bar flush to the bottom with crisp vertical bars".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 56, "bottomOffsetPx": 0, "horizontalMarginPx": 0, "offsetX": 0, "scale": 1,
                "fontSizePx": 23, "fontWeight": 700, "uppercase": false,
                "showBadge": true, "badgeText": "BERACHAH TV", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "bar", "entranceAnim": "slide_up",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#090f1e", "bgSecondary": "#121f3d", "bgOpacity": 0.95,
                    "backdropBlurPx": 10, "borderColor": "#38bdf8", "borderOpacity": 0.25, "borderWidthPx": 1, "borderRadiusPx": 0,
                    "accentPrimary": "#0284c7", "accentSecondary": "#38bdf8", "badgeBg": "#0284c7", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#bae6fd"
                }
            }),
        },
        LayerPreset {
            id: "ticker_floating_pill".into(),
            layer: LayerPresetKind::Ticker,
            name: "Floating Glass Capsule".into(),
            description: "Centered floating pill ticker with wide side margins and frosted obsidian tint".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 54, "bottomOffsetPx": 22, "horizontalMarginPx": 160, "offsetX": 0, "scale": 1,
                "fontSizePx": 22, "fontWeight": 600, "uppercase": false,
                "showBadge": true, "badgeText": "LIVE", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "cross", "entranceAnim": "fade",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#0b1120", "bgSecondary": "#182338", "bgOpacity": 0.84,
                    "backdropBlurPx": 18, "borderColor": "#ffffff", "borderOpacity": 0.22, "borderWidthPx": 1, "borderRadiusPx": 999,
                    "accentPrimary": "#6366f1", "accentSecondary": "#f59e0b", "badgeBg": "#4f46e5", "badgeText": "#ffffff",
                    "textPrimary": "#f8fafc", "textSecondary": "#cbd5e1"
                }
            }),
        },
        LayerPreset {
            id: "ticker_minimal_gold".into(),
            layer: LayerPresetKind::Ticker,
            name: "Minimal Gold Strip".into(),
            description: "Ultra-clean translucent dark strip with no badge and warm gold cross accents".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 48, "bottomOffsetPx": 12, "horizontalMarginPx": 80, "offsetX": 0, "scale": 1,
                "fontSizePx": 22, "fontWeight": 500, "uppercase": false,
                "showBadge": false, "showLogoInBadge": false, "liveDotPulse": false,
                "separator": "cross", "entranceAnim": "fade",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#09090b", "bgSecondary": "#18181b", "bgOpacity": 0.78,
                    "backdropBlurPx": 14, "borderColor": "#fbbf24", "borderOpacity": 0.35, "borderWidthPx": 1, "borderRadiusPx": 12,
                    "accentPrimary": "#f59e0b", "accentSecondary": "#fde68a", "badgeBg": "#f59e0b", "badgeText": "#18181b",
                    "textPrimary": "#fefce8", "textSecondary": "#fde68a"
                }
            }),
        },
        LayerPreset {
            id: "ticker_solid_obsidian".into(),
            layer: LayerPresetKind::Ticker,
            name: "Solid Obsidian Flat".into(),
            description: "Flat matte obsidian bar with no gradient, crisp sky-blue trim & dot separator".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 60, "bottomOffsetPx": 16, "horizontalMarginPx": 28, "offsetX": 0, "scale": 1,
                "fontSizePx": 24, "fontWeight": 600, "uppercase": false,
                "showBadge": true, "badgeText": "BERACHAH LIVE", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "dot", "entranceAnim": "slide_up",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#0b0f17", "bgSecondary": "#0b0f17", "bgOpacity": 0.96,
                    "backdropBlurPx": 0, "borderColor": "#38bdf8", "borderOpacity": 0.28, "borderWidthPx": 1, "borderRadiusPx": 10,
                    "accentPrimary": "#0ea5e9", "accentSecondary": "#38bdf8", "badgeBg": "#0284c7", "badgeText": "#ffffff",
                    "textPrimary": "#f8fafc", "textSecondary": "#bae6fd"
                }
            }),
        },
        LayerPreset {
            id: "ticker_solid_crimson".into(),
            layer: LayerPresetKind::Ticker,
            name: "Solid Crimson Flat".into(),
            description: "Flat royal crimson bar with no gradient, gold badge & sharp broadcast edges".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 58, "bottomOffsetPx": 14, "horizontalMarginPx": 24, "offsetX": 0, "scale": 1,
                "fontSizePx": 23, "fontWeight": 700, "uppercase": true,
                "showBadge": true, "badgeText": "LIVE SERVICE", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "bar", "entranceAnim": "curtain_wipe",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#7f1d1d", "bgSecondary": "#7f1d1d", "bgOpacity": 0.96,
                    "backdropBlurPx": 0, "borderColor": "#fbbf24", "borderOpacity": 0.35, "borderWidthPx": 1, "borderRadiusPx": 8,
                    "accentPrimary": "#f59e0b", "accentSecondary": "#fde68a", "badgeBg": "#fbbf24", "badgeText": "#1f0808",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a"
                }
            }),
        },
        LayerPreset {
            id: "ticker_solid_ivory".into(),
            layer: LayerPresetKind::Ticker,
            name: "Solid Clean Ivory".into(),
            description: "Flat daylight white/ivory bar with no gradient & crisp dark slate typography".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 58, "bottomOffsetPx": 16, "horizontalMarginPx": 32, "offsetX": 0, "scale": 1,
                "fontSizePx": 23, "fontWeight": 700, "uppercase": false,
                "showBadge": true, "badgeText": "BERACHAH", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "cross", "entranceAnim": "fade",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#f8fafc", "bgSecondary": "#f8fafc", "bgOpacity": 0.96,
                    "backdropBlurPx": 0, "borderColor": "#0f172a", "borderOpacity": 0.16, "borderWidthPx": 1, "borderRadiusPx": 12,
                    "accentPrimary": "#c4161a", "accentSecondary": "#d97706", "badgeBg": "#c4161a", "badgeText": "#ffffff",
                    "textPrimary": "#0f172a", "textSecondary": "#334155", "textShadow": false
                }
            }),
        },
        LayerPreset {
            id: "ticker_grad_royal_gold".into(),
            layer: LayerPresetKind::Ticker,
            name: "Royal Navy-Blue Gradient".into(),
            description: "Deep midnight-to-royal blue gradient strip with warm gold diamond dividers".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 62, "bottomOffsetPx": 16, "horizontalMarginPx": 28, "offsetX": 0, "scale": 1,
                "fontSizePx": 24, "fontWeight": 600, "uppercase": false,
                "showBadge": true, "badgeText": "SUNDAY LIVE", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "diamond", "entranceAnim": "slide_up",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#071633", "bgSecondary": "#1e3a8a", "bgOpacity": 0.94,
                    "backdropBlurPx": 14, "borderColor": "#fbbf24", "borderOpacity": 0.34, "borderWidthPx": 1, "borderRadiusPx": 14,
                    "accentPrimary": "#f59e0b", "accentSecondary": "#fde68a", "badgeBg": "#f59e0b", "badgeText": "#0f172a",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a"
                }
            }),
        },
        LayerPreset {
            id: "ticker_grad_sunset_amber".into(),
            layer: LayerPresetKind::Ticker,
            name: "Burgundy-Amber Gradient".into(),
            description: "Rich burgundy-to-amber dusk gradient with warm gold cross accents".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 60, "bottomOffsetPx": 16, "horizontalMarginPx": 28, "offsetX": 0, "scale": 1,
                "fontSizePx": 23, "fontWeight": 600, "uppercase": false,
                "showBadge": true, "badgeText": "WORSHIP", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "cross", "entranceAnim": "expand_center",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#2e0a16", "bgSecondary": "#7c2d12", "bgOpacity": 0.93,
                    "backdropBlurPx": 14, "borderColor": "#fb923c", "borderOpacity": 0.35, "borderWidthPx": 1, "borderRadiusPx": 16,
                    "accentPrimary": "#ea580c", "accentSecondary": "#fbbf24", "badgeBg": "#ea580c", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#fed7aa"
                }
            }),
        },
        LayerPreset {
            id: "ticker_christmas_crimson_solid".into(),
            layer: LayerPresetKind::Ticker,
            name: "Christmas Solid Red & Gold".into(),
            description: "Festive flat holly crimson ticker with candlelight gold badge & warm cream text".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 58, "bottomOffsetPx": 16, "horizontalMarginPx": 28, "offsetX": 0, "scale": 1,
                "fontSizePx": 23, "fontWeight": 700, "uppercase": false,
                "showBadge": true, "badgeText": "CHRISTMAS LIVE", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "cross", "entranceAnim": "curtain_wipe",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#991b1b", "bgSecondary": "#991b1b", "bgOpacity": 0.97,
                    "backdropBlurPx": 0, "borderColor": "#fbbf24", "borderOpacity": 0.7, "borderWidthPx": 1.5, "borderRadiusPx": 12,
                    "accentPrimary": "#dc2626", "accentSecondary": "#fbbf24", "badgeBg": "#fbbf24", "badgeText": "#450a0a",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "accentGlow": true, "textShadow": true, "enableSheen": true
                }
            }),
        },
        LayerPreset {
            id: "ticker_christmas_emerald_grad".into(),
            layer: LayerPresetKind::Ticker,
            name: "Christmas Pine Emerald Frost".into(),
            description: "Evergreen pine gradient ticker with champagne gold accents & frost blur".into(),
            is_builtin: true,
            patch: json!({
                "heightPx": 60, "bottomOffsetPx": 16, "horizontalMarginPx": 28, "offsetX": 0, "scale": 1,
                "fontSizePx": 23, "fontWeight": 700, "uppercase": false,
                "showBadge": true, "badgeText": "JOY TO THE WORLD", "showLogoInBadge": true, "liveDotPulse": true,
                "separator": "diamond", "entranceAnim": "expand_center",
                "style": {
                    "useCustomColors": true, "bgPrimary": "#042f2e", "bgSecondary": "#065f46", "bgOpacity": 0.94,
                    "backdropBlurPx": 14, "borderColor": "#fde68a", "borderOpacity": 0.55, "borderWidthPx": 1.5, "borderRadiusPx": 14,
                    "accentPrimary": "#10b981", "accentSecondary": "#fbbf24", "badgeBg": "#fbbf24", "badgeText": "#042f2e",
                    "textPrimary": "#ffffff", "textSecondary": "#d1fae5",
                    "accentGlow": true, "textShadow": true, "enableSheen": true
                }
            }),
        },
        // ---- LOWER-THIRD ----
        LayerPreset {
            id: "lt_berachah_card".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Berachah Classic Card".into(),
            description: "Signature glass plate with anchor spine, circular emblem & pill badge".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "berachah_card", "position": "bottom_left", "animation": "anchor_unfold",
                "logoShape": "circle", "logoSizePx": 68, "logoGlow": true, "logoEntrance": "spin_settle", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "paddingX": 28, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#081936", "bgSecondary": "#102854", "bgOpacity": 0.93,
                    "backdropBlurPx": 14, "borderColor": "#f8fafc", "borderOpacity": 0.16, "borderWidthPx": 1, "borderRadiusPx": 16,
                    "accentPrimary": "#C4161A", "accentSecondary": "#F59E0B", "badgeBg": "#C4161A", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#dbeafe"
                }
            }),
        },
        LayerPreset {
            id: "lt_minimal_split".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Minimal Line Split".into(),
            description: "Clean editorial line-split card with thin divider and cinema fade".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "minimal_split", "position": "bottom_left", "animation": "cinema_fade",
                "logoShape": "circle", "logoSizePx": 58, "logoGlow": false, "logoEntrance": "fade", "logoPosition": "left",
                "textAlign": "left", "showSpine": false, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "paddingX": 24, "paddingY": 12, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#090d16", "bgSecondary": "#111827", "bgOpacity": 0.86,
                    "backdropBlurPx": 16, "borderColor": "#e2e8f0", "borderOpacity": 0.2, "borderWidthPx": 1, "borderRadiusPx": 12,
                    "accentPrimary": "#38bdf8", "accentSecondary": "#f8fafc", "badgeBg": "#0284c7", "badgeText": "#ffffff",
                    "textPrimary": "#f8fafc", "textSecondary": "#cbd5e1"
                }
            }),
        },
        LayerPreset {
            id: "lt_bold_shadow".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Bold 3D Shadow Plate".into(),
            description: "High-impact broadcast slab with 3D offset drop shadow & uppercase name".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "bold_shadow", "position": "bottom_left", "animation": "elastic_pop",
                "logoShape": "rounded_square", "logoSizePx": 66, "logoGlow": true, "logoEntrance": "pop_scale", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": false,
                "nameUppercase": true, "shadowDepthPx": 12, "paddingX": 28, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#111827", "bgSecondary": "#1f2937", "bgOpacity": 0.96,
                    "backdropBlurPx": 8, "borderColor": "#f59e0b", "borderOpacity": 0.45, "borderWidthPx": 1.5, "borderRadiusPx": 10,
                    "accentPrimary": "#f59e0b", "accentSecondary": "#ef4444", "badgeBg": "#f59e0b", "badgeText": "#111827",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a"
                }
            }),
        },
        LayerPreset {
            id: "lt_newspaper_headline".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Broadcast Masthead".into(),
            description: "Editorial masthead plate with crisp curtain reveal and bold headline weight".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "newspaper_headline", "position": "bottom_left", "animation": "curtain_reveal",
                "logoShape": "rounded_square", "logoSizePx": 62, "logoGlow": false, "logoEntrance": "pop_scale", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "nameFontWeight": 900, "paddingX": 28, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#0f172a", "bgSecondary": "#1e293b", "bgOpacity": 0.95,
                    "backdropBlurPx": 10, "borderColor": "#f8fafc", "borderOpacity": 0.25, "borderWidthPx": 1, "borderRadiusPx": 8,
                    "accentPrimary": "#c4161a", "accentSecondary": "#f8fafc", "badgeBg": "#c4161a", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#e2e8f0"
                }
            }),
        },
        LayerPreset {
            id: "lt_royal_gold".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Royal Gold Ornamental".into(),
            description: "Regal centered/classic gold ornamental plate for keynote sermons".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "golden_ornamental", "position": "bottom_center", "animation": "cinema_fade",
                "logoShape": "circle", "logoSizePx": 64, "logoGlow": true, "logoEntrance": "pop_scale", "logoPosition": "left",
                "textAlign": "center", "showSpine": false, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "paddingX": 34, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#120c04", "bgSecondary": "#261a08", "bgOpacity": 0.94,
                    "backdropBlurPx": 14, "borderColor": "#fbbf24", "borderOpacity": 0.45, "borderWidthPx": 1.5, "borderRadiusPx": 16,
                    "accentPrimary": "#d97706", "accentSecondary": "#fde68a", "badgeBg": "#f59e0b", "badgeText": "#1c1204",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a"
                }
            }),
        },
        LayerPreset {
            id: "lt_editorial_split".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Editorial Dual Boxes".into(),
            description: "Stacked high-contrast broadcast boxes with rounded-square logo".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "editorial_boxes", "position": "bottom_left", "animation": "slide_wipe",
                "logoShape": "rounded_square", "logoSizePx": 66, "logoGlow": false, "logoEntrance": "pop_scale", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": false,
                "paddingX": 26, "paddingY": 12, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#0f172a", "bgSecondary": "#1e293b", "bgOpacity": 0.95,
                    "backdropBlurPx": 10, "borderColor": "#38bdf8", "borderOpacity": 0.3, "borderWidthPx": 1, "borderRadiusPx": 10,
                    "accentPrimary": "#0ea5e9", "accentSecondary": "#f8fafc", "badgeBg": "#0284c7", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#bae6fd"
                }
            }),
        },
        LayerPreset {
            id: "lt_diagonal_broadcast".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Diagonal Broadcast Slash".into(),
            description: "Dynamic angled sports/broadcast ribbon with kinetic split reveal".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "diagonal_slash", "position": "bottom_left", "animation": "split_ribbon",
                "logoShape": "circle", "logoSizePx": 68, "logoGlow": true, "logoEntrance": "spin_settle", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "paddingX": 30, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#090d1b", "bgSecondary": "#1a1033", "bgOpacity": 0.93,
                    "backdropBlurPx": 14, "borderColor": "#a855f7", "borderOpacity": 0.35, "borderWidthPx": 1, "borderRadiusPx": 12,
                    "accentPrimary": "#ec4899", "accentSecondary": "#f59e0b", "badgeBg": "#db2777", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#f5d0fe"
                }
            }),
        },
        LayerPreset {
            id: "lt_glass_pill".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Frosted Glass Capsule".into(),
            description: "Soft pill-shaped frosted lower-third with glass rise animation".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "glass_pill_capsule", "position": "bottom_left", "animation": "glass_rise",
                "logoShape": "circle", "logoSizePx": 64, "logoGlow": true, "logoEntrance": "pop_scale", "logoPosition": "left",
                "textAlign": "left", "showSpine": false, "showBadge": true, "showSubLabel": false, "showDividerLine": false,
                "paddingX": 30, "paddingY": 12, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#0b1528", "bgSecondary": "#132444", "bgOpacity": 0.82,
                    "backdropBlurPx": 20, "borderColor": "#ffffff", "borderOpacity": 0.24, "borderWidthPx": 1, "borderRadiusPx": 999,
                    "accentPrimary": "#38bdf8", "accentSecondary": "#fbbf24", "badgeBg": "#0ea5e9", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#e2e8f0"
                }
            }),
        },
        LayerPreset {
            id: "lt_sidebar_kinetic".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Kinetic Sidebar Drawer".into(),
            description: "Sleek vertical accent bar drawer with smooth kinetic unfold".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "sidebar_drawer", "position": "bottom_left", "animation": "kinetic_split",
                "logoShape": "rounded_square", "logoSizePx": 64, "logoGlow": true, "logoEntrance": "pop_scale", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "paddingX": 28, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#051916", "bgSecondary": "#0c2d27", "bgOpacity": 0.92,
                    "backdropBlurPx": 14, "borderColor": "#10b981", "borderOpacity": 0.32, "borderWidthPx": 1, "borderRadiusPx": 14,
                    "accentPrimary": "#10b981", "accentSecondary": "#fbbf24", "badgeBg": "#059669", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#a7f3d0"
                }
            }),
        },
        LayerPreset {
            id: "lt_live_callout".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Live Callout Frame".into(),
            description: "Sharp broadcast outline frame with elastic pop entrance".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "live_callout", "position": "bottom_right", "animation": "elastic_pop",
                "logoShape": "circle", "logoSizePx": 64, "logoGlow": true, "logoEntrance": "spin_settle", "logoPosition": "right",
                "textAlign": "right", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "paddingX": 28, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#1e0810", "bgSecondary": "#330d19", "bgOpacity": 0.92,
                    "backdropBlurPx": 12, "borderColor": "#fb7185", "borderOpacity": 0.4, "borderWidthPx": 1.5, "borderRadiusPx": 14,
                    "accentPrimary": "#e11d48", "accentSecondary": "#fbbf24", "badgeBg": "#e11d48", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#fecdd3"
                }
            }),
        },
        LayerPreset {
            id: "lt_solid_charcoal".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Solid Charcoal Frame".into(),
            description: "Flat matte charcoal card with no gradient, crisp outline frame & cyan spine".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "outline_frame", "position": "bottom_left", "animation": "slide_wipe",
                "logoShape": "circle", "logoSizePx": 64, "logoGlow": false, "logoEntrance": "pop_scale", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "paddingX": 26, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#111827", "bgSecondary": "#111827", "bgOpacity": 0.96,
                    "backdropBlurPx": 0, "borderColor": "#38bdf8", "borderOpacity": 0.45, "borderWidthPx": 1.5, "borderRadiusPx": 12,
                    "accentPrimary": "#0ea5e9", "accentSecondary": "#38bdf8", "badgeBg": "#0284c7", "badgeText": "#ffffff",
                    "textPrimary": "#f8fafc", "textSecondary": "#bae6fd", "enableSheen": false
                }
            }),
        },
        LayerPreset {
            id: "lt_solid_navy".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Solid Sanctuary Navy".into(),
            description: "Flat deep navy plate with no gradient, crimson badge & warm gold bar".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "berachah_card", "position": "bottom_left", "animation": "anchor_unfold",
                "logoShape": "circle", "logoSizePx": 68, "logoGlow": false, "logoEntrance": "spin_settle", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "paddingX": 28, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#0a192f", "bgSecondary": "#0a192f", "bgOpacity": 0.96,
                    "backdropBlurPx": 0, "borderColor": "#f59e0b", "borderOpacity": 0.35, "borderWidthPx": 1, "borderRadiusPx": 14,
                    "accentPrimary": "#c4161a", "accentSecondary": "#f59e0b", "badgeBg": "#c4161a", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a", "enableSheen": false
                }
            }),
        },
        LayerPreset {
            id: "lt_solid_light_clean".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Solid Daylight White".into(),
            description: "Flat crisp white card with no gradient & high-contrast dark typography".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "minimal_split", "position": "bottom_left", "animation": "cinema_fade",
                "logoShape": "circle", "logoSizePx": 62, "logoGlow": false, "logoEntrance": "fade", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "paddingX": 26, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#f8fafc", "bgSecondary": "#f8fafc", "bgOpacity": 0.96,
                    "backdropBlurPx": 0, "borderColor": "#0f172a", "borderOpacity": 0.16, "borderWidthPx": 1.5, "borderRadiusPx": 12,
                    "accentPrimary": "#c4161a", "accentSecondary": "#d97706", "badgeBg": "#c4161a", "badgeText": "#ffffff",
                    "textPrimary": "#0f172a", "textSecondary": "#475569", "textShadow": false, "enableSheen": false
                }
            }),
        },
        LayerPreset {
            id: "lt_grad_aurora_teal".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Aurora Indigo-Teal Gradient".into(),
            description: "Smooth midnight-indigo to deep-teal gradient ribbon tag with mint highlights".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "liquid_ribbon_tag", "position": "bottom_left", "animation": "glass_rise",
                "logoShape": "circle", "logoSizePx": 66, "logoGlow": true, "logoEntrance": "pop_scale", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "paddingX": 28, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#0f172a", "bgSecondary": "#0d4a48", "bgOpacity": 0.93,
                    "backdropBlurPx": 16, "borderColor": "#2dd4bf", "borderOpacity": 0.36, "borderWidthPx": 1, "borderRadiusPx": 16,
                    "accentPrimary": "#14b8a6", "accentSecondary": "#5eead4", "badgeBg": "#0d9488", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#ccfbf1"
                }
            }),
        },
        LayerPreset {
            id: "lt_grad_crimson_velvet".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Crimson-Velvet Gradient".into(),
            description: "Rich plum-to-crimson gradient cyber plate with gold rim & diagonal sweep".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "racing_cyber", "position": "bottom_left", "animation": "diagonal_sweep",
                "logoShape": "rounded_square", "logoSizePx": 64, "logoGlow": true, "logoEntrance": "spin_settle", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "paddingX": 28, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#1e0618", "bgSecondary": "#5b0e2d", "bgOpacity": 0.94,
                    "backdropBlurPx": 14, "borderColor": "#fbbf24", "borderOpacity": 0.4, "borderWidthPx": 1.5, "borderRadiusPx": 12,
                    "accentPrimary": "#e11d48", "accentSecondary": "#fbbf24", "badgeBg": "#f59e0b", "badgeText": "#1c0512",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a"
                }
            }),
        },
        LayerPreset {
            id: "lt_berachah_red_banner".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Berachah Tamil Red Banner".into(),
            description: "Full-width flat crimson broadcast banner with centered church emblem & large bold Tamil text".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "berachah_full_banner", "position": "bottom_center", "animation": "slide_wipe",
                "logoShape": "circle", "logoSizePx": 168, "logoGlow": false, "logoEntrance": "pop_scale", "logoPosition": "left",
                "textAlign": "center", "showSpine": false, "showBadge": false, "showSubLabel": true, "showDividerLine": false,
                "nameFontSizePx": 82, "roleFontSizePx": 66, "badgeFontSizePx": 54,
                "nameFontWeight": 800, "roleFontWeight": 800,
                "paddingX": 48, "paddingY": 22, "offsetX": 0, "offsetY": -120, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#ef0000", "bgSecondary": "#ef0000", "bgOpacity": 1.0,
                    "backdropBlurPx": 0, "borderColor": "#ffffff", "borderOpacity": 0.0, "borderWidthPx": 0, "borderRadiusPx": 0,
                    "accentPrimary": "#ef0000", "accentSecondary": "#ffffff", "badgeBg": "#ffffff", "badgeText": "#ef0000",
                    "textPrimary": "#ffffff", "textSecondary": "#ffffff",
                    "accentGlow": false, "textShadow": false, "enableSheen": false, "tamilFontFamily": "Noto Sans Tamil"
                }
            }),
        },
        LayerPreset {
            id: "lt_christmas_candlelight_crimson".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Christmas Candlelight Red & Gold".into(),
            description: "Ornamental holly crimson lower-third framed with warm candlelight gold trim".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "golden_ornamental", "position": "bottom_left", "animation": "curtain_reveal",
                "logoShape": "circle", "logoSizePx": 70, "logoGlow": true, "logoEntrance": "spin_settle", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": true,
                "nameFontSizePx": 30, "roleFontSizePx": 16, "badgeFontSizePx": 12,
                "nameFontWeight": 800, "roleFontWeight": 600,
                "paddingX": 28, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#881313", "bgSecondary": "#881313", "bgOpacity": 0.97,
                    "backdropBlurPx": 0, "borderColor": "#fbbf24", "borderOpacity": 0.72, "borderWidthPx": 2, "borderRadiusPx": 12,
                    "accentPrimary": "#dc2626", "accentSecondary": "#fbbf24", "badgeBg": "#fbbf24", "badgeText": "#450a0a",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "accentGlow": true, "textShadow": true, "enableSheen": true
                }
            }),
        },
        LayerPreset {
            id: "lt_christmas_emerald_frost".into(),
            layer: LayerPresetKind::LowerThird,
            name: "Christmas Pine Emerald Frost".into(),
            description: "Deep evergreen pine gradient lower-third with frosted glass & champagne gold ribbon".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "liquid_ribbon_tag", "position": "bottom_left", "animation": "elastic_pop",
                "logoShape": "circle", "logoSizePx": 68, "logoGlow": true, "logoEntrance": "pop_scale", "logoPosition": "left",
                "textAlign": "left", "showSpine": true, "showBadge": true, "showSubLabel": true, "showDividerLine": false,
                "nameFontSizePx": 30, "roleFontSizePx": 16, "badgeFontSizePx": 12,
                "nameFontWeight": 800, "roleFontWeight": 600,
                "paddingX": 28, "paddingY": 14, "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#042f2e", "bgSecondary": "#065f46", "bgOpacity": 0.94,
                    "backdropBlurPx": 14, "borderColor": "#fde68a", "borderOpacity": 0.58, "borderWidthPx": 1.5, "borderRadiusPx": 14,
                    "accentPrimary": "#10b981", "accentSecondary": "#fbbf24", "badgeBg": "#fbbf24", "badgeText": "#042f2e",
                    "textPrimary": "#ffffff", "textSecondary": "#d1fae5",
                    "accentGlow": true, "textShadow": true, "enableSheen": true
                }
            }),
        },
        // ---- CONTACT ----
        LayerPreset {
            id: "contact_brand_ribbon".into(),
            layer: LayerPresetKind::Contact,
            name: "Berachah Prayer Card".into(),
            description: "Bottom-right studio card with squircle icon, pulse ring & brand ribbon".into(),
            is_builtin: true,
            patch: json!({
                "position": "bottom_right", "animation": "brand_ribbon", "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#081936", "bgSecondary": "#102854", "bgOpacity": 0.93,
                    "backdropBlurPx": 14, "borderColor": "#f8fafc", "borderOpacity": 0.16, "borderWidthPx": 1,
                    "accentPrimary": "#C4161A", "accentSecondary": "#F59E0B", "badgeBg": "#C4161A", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#dbeafe",
                    "layoutVariant": "studio_card", "iconShape": "squircle",
                    "showIcon": true, "showSpine": true, "showDivider": true, "showPulseRing": true, "showScanBeam": true,
                    "borderRadiusPx": -1, "paddingX": 28, "paddingY": 14,
                    "iconBgPrimary": "#C4161A", "iconBgSecondary": "#F59E0B"
                }
            }),
        },
        LayerPreset {
            id: "contact_top_pill".into(),
            layer: LayerPresetKind::Contact,
            name: "Top Center Stream Pill".into(),
            description: "Sleek top-center frosted capsule that stays clear of lower-thirds".into(),
            is_builtin: true,
            patch: json!({
                "position": "top_center", "animation": "glass_pop", "offsetX": 0, "offsetY": 0, "scale": 0.95,
                "style": {
                    "useCustomColors": true, "layoutVariant": "compact_pill",
                    "bgPrimary": "#08172e", "bgSecondary": "#0e274d", "bgOpacity": 0.88, "backdropBlurPx": 18,
                    "borderColor": "#38bdf8", "borderOpacity": 0.34, "borderWidthPx": 1, "borderRadiusPx": 999,
                    "accentPrimary": "#0284c7", "accentSecondary": "#fbbf24", "badgeBg": "#0284c7", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#bae6fd",
                    "iconShape": "circle", "iconSizePx": 50, "paddingX": 24, "paddingY": 10,
                    "showSpine": false, "showDivider": true, "showPulseRing": true,
                    "iconBgPrimary": "#0284c7", "iconBgSecondary": "#38bdf8"
                }
            }),
        },
        LayerPreset {
            id: "contact_split_badge".into(),
            layer: LayerPresetKind::Contact,
            name: "Top-Right Split Callout".into(),
            description: "Floating header badge card in top-right with obsidian scan beam".into(),
            is_builtin: true,
            patch: json!({
                "position": "top_right", "animation": "obsidian_scan", "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "layoutVariant": "split_badge_card",
                    "bgPrimary": "#090d16", "bgSecondary": "#151d30", "bgOpacity": 0.93, "backdropBlurPx": 14,
                    "borderColor": "#f59e0b", "borderOpacity": 0.35, "borderWidthPx": 1, "borderRadiusPx": 14,
                    "accentPrimary": "#c4161a", "accentSecondary": "#f59e0b", "badgeBg": "#c4161a", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "iconShape": "squircle", "paddingX": 28, "paddingY": 14,
                    "showSpine": true, "showDivider": true, "showPulseRing": true, "showScanBeam": true,
                    "iconBgPrimary": "#c4161a", "iconBgSecondary": "#f59e0b"
                }
            }),
        },
        LayerPreset {
            id: "contact_minimal_strip".into(),
            layer: LayerPresetKind::Contact,
            name: "Minimal Glass Strip".into(),
            description: "Lightweight translucent strip in bottom-left with subtle slide".into(),
            is_builtin: true,
            patch: json!({
                "position": "bottom_left", "animation": "minimal_slide", "offsetX": 0, "offsetY": 0, "scale": 0.95,
                "style": {
                    "useCustomColors": true, "layoutVariant": "minimal_strip",
                    "bgPrimary": "#090d16", "bgSecondary": "#111827", "bgOpacity": 0.72, "backdropBlurPx": 16,
                    "borderColor": "#ffffff", "borderOpacity": 0.2, "borderWidthPx": 1, "borderRadiusPx": 12,
                    "accentPrimary": "#10b981", "accentSecondary": "#fde68a", "badgeBg": "#059669", "badgeText": "#ffffff",
                    "textPrimary": "#f8fafc", "textSecondary": "#a7f3d0",
                    "iconShape": "circle", "iconSizePx": 48, "paddingX": 20, "paddingY": 10,
                    "showSpine": false, "showDivider": false, "showPulseRing": false, "showScanBeam": false,
                    "iconBgPrimary": "#059669", "iconBgSecondary": "#34d399"
                }
            }),
        },
        LayerPreset {
            id: "contact_gold_sanctuary".into(),
            layer: LayerPresetKind::Contact,
            name: "Sanctuary Gold Card".into(),
            description: "Warm gold & dark espresso studio card with glass pop entrance".into(),
            is_builtin: true,
            patch: json!({
                "position": "bottom_right", "animation": "glass_pop", "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "layoutVariant": "studio_card",
                    "bgPrimary": "#181105", "bgSecondary": "#2c1f08", "bgOpacity": 0.94, "backdropBlurPx": 14,
                    "borderColor": "#fbbf24", "borderOpacity": 0.42, "borderWidthPx": 1.5, "borderRadiusPx": 16,
                    "accentPrimary": "#d97706", "accentSecondary": "#fde68a", "badgeBg": "#f59e0b", "badgeText": "#1c1204",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "iconShape": "squircle", "paddingX": 28, "paddingY": 14,
                    "showSpine": true, "showDivider": true, "showPulseRing": true, "showScanBeam": true,
                    "iconBgPrimary": "#d97706", "iconBgSecondary": "#fbbf24"
                }
            }),
        },
        LayerPreset {
            id: "contact_crimson_urgent".into(),
            layer: LayerPresetKind::Contact,
            name: "Crimson Prayer Line".into(),
            description: "High-visibility crimson & amber prayer callout card".into(),
            is_builtin: true,
            patch: json!({
                "position": "bottom_right", "animation": "brand_ribbon", "offsetX": 0, "offsetY": 0, "scale": 1.05,
                "style": {
                    "useCustomColors": true, "layoutVariant": "split_badge_card",
                    "bgPrimary": "#24060e", "bgSecondary": "#450a18", "bgOpacity": 0.94, "backdropBlurPx": 12,
                    "borderColor": "#fb7185", "borderOpacity": 0.38, "borderWidthPx": 1.5, "borderRadiusPx": 16,
                    "accentPrimary": "#e11d48", "accentSecondary": "#fbbf24", "badgeBg": "#e11d48", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#fecdd3",
                    "iconShape": "circle", "paddingX": 28, "paddingY": 14,
                    "showSpine": true, "showDivider": true, "showPulseRing": true, "showScanBeam": true,
                    "iconBgPrimary": "#e11d48", "iconBgSecondary": "#fbbf24"
                }
            }),
        },
        LayerPreset {
            id: "contact_solid_slate".into(),
            layer: LayerPresetKind::Contact,
            name: "Solid Slate Matte".into(),
            description: "Flat matte dark slate card with no gradient & crisp sky-blue icon".into(),
            is_builtin: true,
            patch: json!({
                "position": "bottom_right", "animation": "minimal_slide", "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "layoutVariant": "studio_card",
                    "bgPrimary": "#111827", "bgSecondary": "#111827", "bgOpacity": 0.96, "backdropBlurPx": 0,
                    "borderColor": "#38bdf8", "borderOpacity": 0.35, "borderWidthPx": 1.5, "borderRadiusPx": 14,
                    "accentPrimary": "#0ea5e9", "accentSecondary": "#38bdf8", "badgeBg": "#0284c7", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#bae6fd",
                    "iconShape": "squircle", "paddingX": 28, "paddingY": 14,
                    "showSpine": true, "showDivider": true, "showPulseRing": true, "showScanBeam": false, "enableSheen": false,
                    "iconBgPrimary": "#0284c7", "iconBgSecondary": "#0284c7"
                }
            }),
        },
        LayerPreset {
            id: "contact_solid_crimson".into(),
            layer: LayerPresetKind::Contact,
            name: "Solid Crimson Badge".into(),
            description: "Flat crimson prayer callout with no gradient, gold badge & sharp white text".into(),
            is_builtin: true,
            patch: json!({
                "position": "bottom_right", "animation": "brand_ribbon", "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "layoutVariant": "split_badge_card",
                    "bgPrimary": "#7f1d1d", "bgSecondary": "#7f1d1d", "bgOpacity": 0.96, "backdropBlurPx": 0,
                    "borderColor": "#fbbf24", "borderOpacity": 0.4, "borderWidthPx": 1.5, "borderRadiusPx": 14,
                    "accentPrimary": "#f59e0b", "accentSecondary": "#fde68a", "badgeBg": "#fbbf24", "badgeText": "#1f0808",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "iconShape": "circle", "paddingX": 28, "paddingY": 14,
                    "showSpine": true, "showDivider": true, "showPulseRing": true, "showScanBeam": false, "enableSheen": false,
                    "iconBgPrimary": "#d97706", "iconBgSecondary": "#d97706"
                }
            }),
        },
        LayerPreset {
            id: "contact_solid_light".into(),
            layer: LayerPresetKind::Contact,
            name: "Solid Daylight Pill".into(),
            description: "Flat crisp white pill with no gradient, dark text & vibrant green icon".into(),
            is_builtin: true,
            patch: json!({
                "position": "top_center", "animation": "glass_pop", "offsetX": 0, "offsetY": 0, "scale": 0.95,
                "style": {
                    "useCustomColors": true, "layoutVariant": "compact_pill",
                    "bgPrimary": "#f8fafc", "bgSecondary": "#f8fafc", "bgOpacity": 0.97, "backdropBlurPx": 0,
                    "borderColor": "#0f172a", "borderOpacity": 0.16, "borderWidthPx": 1.5, "borderRadiusPx": 999,
                    "accentPrimary": "#059669", "accentSecondary": "#10b981", "badgeBg": "#059669", "badgeText": "#ffffff",
                    "textPrimary": "#0f172a", "textSecondary": "#334155", "textShadow": false, "enableSheen": false,
                    "iconShape": "circle", "iconSizePx": 50, "paddingX": 24, "paddingY": 10,
                    "showSpine": false, "showDivider": true, "showPulseRing": true, "showScanBeam": false,
                    "iconBgPrimary": "#059669", "iconBgSecondary": "#059669"
                }
            }),
        },
        LayerPreset {
            id: "contact_grad_ocean_blue".into(),
            layer: LayerPresetKind::Contact,
            name: "Ocean Navy-Blue Gradient".into(),
            description: "Deep navy-to-ocean cyan gradient card with scan beam & luminous pulse ring".into(),
            is_builtin: true,
            patch: json!({
                "position": "bottom_right", "animation": "obsidian_scan", "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "layoutVariant": "studio_card",
                    "bgPrimary": "#071630", "bgSecondary": "#0c4a6e", "bgOpacity": 0.94, "backdropBlurPx": 14,
                    "borderColor": "#38bdf8", "borderOpacity": 0.4, "borderWidthPx": 1.5, "borderRadiusPx": 16,
                    "accentPrimary": "#0284c7", "accentSecondary": "#38bdf8", "badgeBg": "#0284c7", "badgeText": "#ffffff",
                    "textPrimary": "#ffffff", "textSecondary": "#bae6fd",
                    "iconShape": "squircle", "paddingX": 28, "paddingY": 14,
                    "showSpine": true, "showDivider": true, "showPulseRing": true, "showScanBeam": true,
                    "iconBgPrimary": "#0284c7", "iconBgSecondary": "#38bdf8"
                }
            }),
        },
        LayerPreset {
            id: "contact_grad_plum_gold".into(),
            layer: LayerPresetKind::Contact,
            name: "Royal Plum-Gold Gradient".into(),
            description: "Imperial violet-plum gradient card with warm gold badge & glass pop".into(),
            is_builtin: true,
            patch: json!({
                "position": "top_right", "animation": "glass_pop", "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "layoutVariant": "split_badge_card",
                    "bgPrimary": "#1f0b2e", "bgSecondary": "#4c1d4b", "bgOpacity": 0.94, "backdropBlurPx": 14,
                    "borderColor": "#fbbf24", "borderOpacity": 0.42, "borderWidthPx": 1.5, "borderRadiusPx": 16,
                    "accentPrimary": "#d97706", "accentSecondary": "#fbbf24", "badgeBg": "#f59e0b", "badgeText": "#1f0b2e",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "iconShape": "circle", "paddingX": 28, "paddingY": 14,
                    "showSpine": true, "showDivider": true, "showPulseRing": true, "showScanBeam": true,
                    "iconBgPrimary": "#c026d3", "iconBgSecondary": "#f59e0b"
                }
            }),
        },
        LayerPreset {
            id: "contact_berachah_red_banner".into(),
            layer: LayerPresetKind::Contact,
            name: "Berachah Tamil Red Banner".into(),
            description: "Full-width flat crimson prayer banner with centered logo, bold Tamil heading & phone".into(),
            is_builtin: true,
            patch: json!({
                "position": "bottom_center", "animation": "minimal_slide", "offsetX": 0, "offsetY": -120, "scale": 1,
                "style": {
                    "useCustomColors": true, "layoutVariant": "full_banner",
                    "bgPrimary": "#ef0000", "bgSecondary": "#ef0000", "bgOpacity": 1.0, "backdropBlurPx": 0,
                    "borderColor": "#ffffff", "borderOpacity": 0.0, "borderWidthPx": 0, "borderRadiusPx": 0,
                    "accentPrimary": "#ef0000", "accentSecondary": "#ffffff", "badgeBg": "#ffffff", "badgeText": "#ef0000",
                    "textPrimary": "#ffffff", "textSecondary": "#ffffff",
                    "textShadow": false, "accentGlow": false, "enableSheen": false, "tamilFontFamily": "Noto Sans Tamil",
                    "labelFontSizePx": 82, "subTextFontSizePx": 66, "numberFontSizePx": 58, "letterSpacingPx": 0,
                    "paddingX": 48, "paddingY": 22,
                    "showIcon": true, "iconShape": "circle", "iconSizePx": 168,
                    "showSpine": false, "showDivider": false, "showPulseRing": false, "showScanBeam": false,
                    "iconBgPrimary": "#ffffff", "iconBgSecondary": "#ffffff"
                }
            }),
        },
        LayerPreset {
            id: "contact_christmas_crimson_solid".into(),
            layer: LayerPresetKind::Contact,
            name: "Christmas Solid Red & Gold".into(),
            description: "Festive flat holly crimson prayer card with warm candlelight gold icon & trim".into(),
            is_builtin: true,
            patch: json!({
                "position": "bottom_right", "animation": "brand_ribbon", "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "layoutVariant": "studio_card",
                    "bgPrimary": "#991b1b", "bgSecondary": "#991b1b", "bgOpacity": 0.97, "backdropBlurPx": 0,
                    "borderColor": "#fbbf24", "borderOpacity": 0.65, "borderWidthPx": 1.5, "borderRadiusPx": 16,
                    "accentPrimary": "#fbbf24", "accentSecondary": "#f59e0b", "badgeBg": "#fbbf24", "badgeText": "#450a0a",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "textShadow": true, "accentGlow": true, "enableSheen": true,
                    "iconShape": "squircle", "showSpine": true, "showDivider": true, "showPulseRing": true, "showScanBeam": false,
                    "iconBgPrimary": "#fbbf24", "iconBgSecondary": "#fbbf24"
                }
            }),
        },
        LayerPreset {
            id: "contact_christmas_emerald_grad".into(),
            layer: LayerPresetKind::Contact,
            name: "Christmas Pine Emerald Frost".into(),
            description: "Deep evergreen gradient prayer card with champagne gold badge & frosted blur".into(),
            is_builtin: true,
            patch: json!({
                "position": "bottom_right", "animation": "glass_pop", "offsetX": 0, "offsetY": 0, "scale": 1,
                "style": {
                    "useCustomColors": true, "layoutVariant": "split_badge_card",
                    "bgPrimary": "#042f2e", "bgSecondary": "#065f46", "bgOpacity": 0.94, "backdropBlurPx": 14,
                    "borderColor": "#fde68a", "borderOpacity": 0.55, "borderWidthPx": 1.5, "borderRadiusPx": 16,
                    "accentPrimary": "#10b981", "accentSecondary": "#fbbf24", "badgeBg": "#fbbf24", "badgeText": "#042f2e",
                    "textPrimary": "#ffffff", "textSecondary": "#d1fae5",
                    "textShadow": true, "accentGlow": true, "enableSheen": true,
                    "iconShape": "circle", "showSpine": true, "showDivider": true, "showPulseRing": true, "showScanBeam": true,
                    "iconBgPrimary": "#059669", "iconBgSecondary": "#fbbf24"
                }
            }),
        },
        // ---- BANNER ----
        LayerPreset {
            id: "banner_berachah_red_exact".into(),
            layer: LayerPresetKind::Banner,
            name: "Berachah Classic Red (Exact)".into(),
            description: "Flat vivid crimson edge-to-edge band with centered church emblem & crisp white bold text".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "center_logo_solid", "animation": "slide_up", "position": "bottom",
                "bottomOffsetPx": 185, "horizontalMarginPx": 0, "heightPx": 210, "offsetX": 0, "offsetY": 0, "scale": 1,
                "logoSizePx": 168, "showLogo": true, "logoShape": "circle",
                "leftFontSizePx": 82, "rightHeadingFontSizePx": 66, "rightSubtextFontSizePx": 58,
                "leftFontWeight": 800, "rightFontWeight": 800, "showBadge": false, "showDividerLine": false,
                "paddingX": 48, "paddingY": 20,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#ef0000", "bgSecondary": "#ef0000", "bgOpacity": 1.0,
                    "backdropBlurPx": 0, "borderColor": "#ffffff", "borderOpacity": 0.0, "borderWidthPx": 0, "borderRadiusPx": 0,
                    "accentPrimary": "#ef0000", "accentSecondary": "#ffffff", "badgeBg": "#ffffff", "badgeText": "#ef0000",
                    "textPrimary": "#ffffff", "textSecondary": "#ffffff",
                    "accentGlow": false, "textShadow": false, "enableSheen": false, "tamilFontFamily": "Noto Sans Tamil"
                }
            }),
        },
        LayerPreset {
            id: "banner_solid_sanctuary_navy".into(),
            layer: LayerPresetKind::Banner,
            name: "Solid Sanctuary Navy".into(),
            description: "Flat matte midnight navy ribbon with top & bottom warm gold trim".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "top_bar_ribbon", "animation": "curtain_reveal", "position": "bottom",
                "bottomOffsetPx": 170, "horizontalMarginPx": 0, "heightPx": 200, "offsetX": 0, "offsetY": 0, "scale": 1,
                "logoSizePx": 156, "showLogo": true, "logoShape": "circle",
                "leftFontSizePx": 76, "rightHeadingFontSizePx": 58, "rightSubtextFontSizePx": 54,
                "leftFontWeight": 800, "rightFontWeight": 800, "showBadge": true, "showDividerLine": true,
                "paddingX": 56, "paddingY": 18,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#0a192f", "bgSecondary": "#0a192f", "bgOpacity": 0.98,
                    "backdropBlurPx": 0, "borderColor": "#fbbf24", "borderOpacity": 0.9, "borderWidthPx": 3, "borderRadiusPx": 0,
                    "accentPrimary": "#f59e0b", "accentSecondary": "#fde68a", "badgeBg": "#f59e0b", "badgeText": "#0a192f",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "accentGlow": false, "textShadow": false, "enableSheen": false, "tamilFontFamily": "Noto Sans Tamil"
                }
            }),
        },
        LayerPreset {
            id: "banner_solid_obsidian_gold".into(),
            layer: LayerPresetKind::Banner,
            name: "Solid Obsidian & Gold".into(),
            description: "Flat deep charcoal-black split band with warm amber highlight & sleek divider".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "split_accent_band", "animation": "wipe_left", "position": "bottom",
                "bottomOffsetPx": 175, "horizontalMarginPx": 40, "heightPx": 196, "offsetX": 0, "offsetY": 0, "scale": 1,
                "logoSizePx": 150, "showLogo": true, "logoShape": "circle",
                "leftFontSizePx": 74, "rightHeadingFontSizePx": 56, "rightSubtextFontSizePx": 54,
                "leftFontWeight": 800, "rightFontWeight": 800, "showBadge": false, "showDividerLine": true,
                "paddingX": 48, "paddingY": 18,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#111827", "bgSecondary": "#111827", "bgOpacity": 0.97,
                    "backdropBlurPx": 0, "borderColor": "#f59e0b", "borderOpacity": 0.65, "borderWidthPx": 2, "borderRadiusPx": 14,
                    "accentPrimary": "#f59e0b", "accentSecondary": "#fbbf24", "badgeBg": "#f59e0b", "badgeText": "#111827",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "accentGlow": false, "textShadow": false, "enableSheen": false, "tamilFontFamily": "Noto Sans Tamil"
                }
            }),
        },
        LayerPreset {
            id: "banner_solid_daylight_ivory".into(),
            layer: LayerPresetKind::Banner,
            name: "Solid Clean Daylight".into(),
            description: "Crisp flat white broadcast band with bold crimson title & dark slate phone block".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "floating_wide_card", "animation": "cinema_fade", "position": "bottom",
                "bottomOffsetPx": 165, "horizontalMarginPx": 48, "heightPx": 192, "offsetX": 0, "offsetY": 0, "scale": 1,
                "logoSizePx": 148, "showLogo": true, "logoShape": "circle",
                "leftFontSizePx": 74, "rightHeadingFontSizePx": 56, "rightSubtextFontSizePx": 52,
                "leftFontWeight": 800, "rightFontWeight": 800, "showBadge": false, "showDividerLine": true,
                "paddingX": 48, "paddingY": 18,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#f8fafc", "bgSecondary": "#f8fafc", "bgOpacity": 0.98,
                    "backdropBlurPx": 0, "borderColor": "#dc2626", "borderOpacity": 0.85, "borderWidthPx": 3, "borderRadiusPx": 16,
                    "accentPrimary": "#dc2626", "accentSecondary": "#0f172a", "badgeBg": "#dc2626", "badgeText": "#ffffff",
                    "textPrimary": "#0f172a", "textSecondary": "#dc2626",
                    "accentGlow": false, "textShadow": false, "enableSheen": false, "tamilFontFamily": "Noto Sans Tamil"
                }
            }),
        },
        LayerPreset {
            id: "banner_grad_royal_crimson".into(),
            layer: LayerPresetKind::Banner,
            name: "Royal Crimson Gradient".into(),
            description: "Rich velvet-crimson to scarlet broadcast gradient with subtle sheen & center glow".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "center_logo_solid", "animation": "elastic_pop", "position": "bottom",
                "bottomOffsetPx": 180, "horizontalMarginPx": 0, "heightPx": 208, "offsetX": 0, "offsetY": 0, "scale": 1,
                "logoSizePx": 164, "showLogo": true, "logoShape": "circle",
                "leftFontSizePx": 80, "rightHeadingFontSizePx": 62, "rightSubtextFontSizePx": 56,
                "leftFontWeight": 800, "rightFontWeight": 800, "showBadge": false, "showDividerLine": false,
                "paddingX": 48, "paddingY": 20,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#6b0000", "bgSecondary": "#e60023", "bgOpacity": 0.98,
                    "backdropBlurPx": 8, "borderColor": "#fbbf24", "borderOpacity": 0.45, "borderWidthPx": 2, "borderRadiusPx": 0,
                    "accentPrimary": "#e60023", "accentSecondary": "#fde68a", "badgeBg": "#fbbf24", "badgeText": "#450a0a",
                    "textPrimary": "#ffffff", "textSecondary": "#ffffff",
                    "accentGlow": true, "textShadow": true, "enableSheen": true, "tamilFontFamily": "Noto Sans Tamil"
                }
            }),
        },
        LayerPreset {
            id: "banner_grad_midnight_sapphire".into(),
            layer: LayerPresetKind::Banner,
            name: "Midnight Sapphire Glass".into(),
            description: "Deep navy-to-sapphire blue gradient floating card with frosted glass & sky trim".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "floating_wide_card", "animation": "slide_up", "position": "bottom",
                "bottomOffsetPx": 170, "horizontalMarginPx": 56, "heightPx": 198, "offsetX": 0, "offsetY": 0, "scale": 1,
                "logoSizePx": 154, "showLogo": true, "logoShape": "circle",
                "leftFontSizePx": 74, "rightHeadingFontSizePx": 58, "rightSubtextFontSizePx": 54,
                "leftFontWeight": 800, "rightFontWeight": 800, "showBadge": true, "showDividerLine": true,
                "paddingX": 48, "paddingY": 18,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#06132b", "bgSecondary": "#1d4ed8", "bgOpacity": 0.92,
                    "backdropBlurPx": 16, "borderColor": "#38bdf8", "borderOpacity": 0.5, "borderWidthPx": 2, "borderRadiusPx": 20,
                    "accentPrimary": "#0284c7", "accentSecondary": "#7dd3fc", "badgeBg": "#38bdf8", "badgeText": "#082f49",
                    "textPrimary": "#ffffff", "textSecondary": "#bae6fd",
                    "accentGlow": true, "textShadow": true, "enableSheen": true, "tamilFontFamily": "Noto Sans Tamil"
                }
            }),
        },
        LayerPreset {
            id: "banner_grad_emerald_grace".into(),
            layer: LayerPresetKind::Banner,
            name: "Emerald Sanctuary Gradient".into(),
            description: "Deep forest-to-emerald gradient band with mint & warm gold typography".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "top_bar_ribbon", "animation": "curtain_reveal", "position": "bottom",
                "bottomOffsetPx": 175, "horizontalMarginPx": 0, "heightPx": 202, "offsetX": 0, "offsetY": 0, "scale": 1,
                "logoSizePx": 158, "showLogo": true, "logoShape": "circle",
                "leftFontSizePx": 76, "rightHeadingFontSizePx": 60, "rightSubtextFontSizePx": 54,
                "leftFontWeight": 800, "rightFontWeight": 800, "showBadge": false, "showDividerLine": true,
                "paddingX": 48, "paddingY": 18,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#041f1c", "bgSecondary": "#0d5c4d", "bgOpacity": 0.95,
                    "backdropBlurPx": 12, "borderColor": "#34d399", "borderOpacity": 0.55, "borderWidthPx": 2, "borderRadiusPx": 0,
                    "accentPrimary": "#10b981", "accentSecondary": "#fde68a", "badgeBg": "#10b981", "badgeText": "#042f2e",
                    "textPrimary": "#ffffff", "textSecondary": "#a7f3d0",
                    "accentGlow": true, "textShadow": true, "enableSheen": true, "tamilFontFamily": "Noto Sans Tamil"
                }
            }),
        },
        LayerPreset {
            id: "banner_grad_royal_purple".into(),
            layer: LayerPresetKind::Banner,
            name: "Worship Plum-Gold Gradient".into(),
            description: "Imperial violet-plum gradient split banner with glowing gold accents".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "split_accent_band", "animation": "elastic_pop", "position": "bottom",
                "bottomOffsetPx": 175, "horizontalMarginPx": 32, "heightPx": 200, "offsetX": 0, "offsetY": 0, "scale": 1,
                "logoSizePx": 156, "showLogo": true, "logoShape": "circle",
                "leftFontSizePx": 74, "rightHeadingFontSizePx": 58, "rightSubtextFontSizePx": 54,
                "leftFontWeight": 800, "rightFontWeight": 800, "showBadge": true, "showDividerLine": true,
                "paddingX": 48, "paddingY": 18,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#1e0936", "bgSecondary": "#5b1b6d", "bgOpacity": 0.95,
                    "backdropBlurPx": 14, "borderColor": "#fbbf24", "borderOpacity": 0.55, "borderWidthPx": 2, "borderRadiusPx": 18,
                    "accentPrimary": "#d97706", "accentSecondary": "#fbbf24", "badgeBg": "#fbbf24", "badgeText": "#1e0936",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "accentGlow": true, "textShadow": true, "enableSheen": true, "tamilFontFamily": "Noto Sans Tamil"
                }
            }),
        },
        LayerPreset {
            id: "banner_christmas_crimson_gold".into(),
            layer: LayerPresetKind::Banner,
            name: "Christmas Candlelight Red & Gold".into(),
            description: "Edge-to-edge solid holly crimson banner framed with candlelight gold trim & dividers".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "top_bar_ribbon", "animation": "curtain_reveal", "position": "bottom",
                "bottomOffsetPx": 180, "horizontalMarginPx": 0, "heightPx": 208, "offsetX": 0, "offsetY": 0, "scale": 1,
                "logoSizePx": 164, "showLogo": true, "logoShape": "circle",
                "leftFontSizePx": 80, "rightHeadingFontSizePx": 62, "rightSubtextFontSizePx": 56,
                "leftFontWeight": 800, "rightFontWeight": 800, "showBadge": true, "showDividerLine": true,
                "paddingX": 48, "paddingY": 20,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#991b1b", "bgSecondary": "#991b1b", "bgOpacity": 1.0,
                    "backdropBlurPx": 0, "borderColor": "#fbbf24", "borderOpacity": 0.95, "borderWidthPx": 3, "borderRadiusPx": 0,
                    "accentPrimary": "#dc2626", "accentSecondary": "#fbbf24", "badgeBg": "#fbbf24", "badgeText": "#450a0a",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "accentGlow": true, "textShadow": true, "enableSheen": true, "tamilFontFamily": "Noto Sans Tamil"
                }
            }),
        },
        LayerPreset {
            id: "banner_christmas_emerald_snow".into(),
            layer: LayerPresetKind::Banner,
            name: "Christmas Bethlehem Emerald Gradient".into(),
            description: "Evergreen pine frosted floating banner with champagne gold border & crisp snow typography".into(),
            is_builtin: true,
            patch: json!({
                "layoutVariant": "floating_wide_card", "animation": "elastic_pop", "position": "bottom",
                "bottomOffsetPx": 180, "horizontalMarginPx": 36, "heightPx": 200, "offsetX": 0, "offsetY": 0, "scale": 1,
                "logoSizePx": 156, "showLogo": true, "logoShape": "circle",
                "leftFontSizePx": 74, "rightHeadingFontSizePx": 58, "rightSubtextFontSizePx": 54,
                "leftFontWeight": 800, "rightFontWeight": 800, "showBadge": true, "showDividerLine": true,
                "paddingX": 48, "paddingY": 18,
                "style": {
                    "useCustomColors": true, "bgPrimary": "#042f2e", "bgSecondary": "#065f46", "bgOpacity": 0.95,
                    "backdropBlurPx": 14, "borderColor": "#fbbf24", "borderOpacity": 0.65, "borderWidthPx": 2, "borderRadiusPx": 20,
                    "accentPrimary": "#10b981", "accentSecondary": "#fbbf24", "badgeBg": "#fbbf24", "badgeText": "#042f2e",
                    "textPrimary": "#ffffff", "textSecondary": "#fde68a",
                    "accentGlow": true, "textShadow": true, "enableSheen": true, "tamilFontFamily": "Noto Sans Tamil"
                }
            }),
        },
    ]
}

pub fn apply_layer_preset_to_state(state: &StudioState, preset: &LayerPreset) -> StudioState {
    let mut next = state.clone();
    match preset.layer {
        LayerPresetKind::Ticker => {
            next.active_layer_presets.ticker = Some(preset.id.clone());
            let mut val = serde_json::to_value(&TickerConfig::default()).unwrap_or_default();
            merge_json_objects(&mut val, preset.patch.clone());
            if let Ok(mut merged) = serde_json::from_value::<TickerConfig>(val) {
                merged.visible = state.ticker.visible;
                merged.items = state.ticker.items.clone();
                next.ticker = merged;
            }
        }
        LayerPresetKind::LowerThird => {
            next.active_layer_presets.lower_third = Some(preset.id.clone());
            let mut val = serde_json::to_value(&LowerThirdConfig::default()).unwrap_or_default();
            merge_json_objects(&mut val, preset.patch.clone());
            if let Ok(mut merged) = serde_json::from_value::<LowerThirdConfig>(val) {
                merged.items = state.lower_third.items.clone();
                merged.active_item_id = state.lower_third.active_item_id.clone();
                merged.visible = state.lower_third.visible;
                merged.trigger = state.lower_third.trigger.clone();
                next.lower_third = merged;
            }
        }
        LayerPresetKind::Banner => {
            next.active_layer_presets.banner = Some(preset.id.clone());
            let mut val = serde_json::to_value(&BannerConfig::default()).unwrap_or_default();
            merge_json_objects(&mut val, preset.patch.clone());
            if let Ok(mut merged) = serde_json::from_value::<BannerConfig>(val) {
                merged.visible = state.banner.visible;
                merged.items = state.banner.items.clone();
                merged.active_item_id = state.banner.active_item_id.clone();
                next.banner = merged;
            }
        }
        LayerPresetKind::Contact => {
            next.active_layer_presets.contact = Some(preset.id.clone());
            let mut val = serde_json::to_value(&ContactConfig::default()).unwrap_or_default();
            merge_json_objects(&mut val, preset.patch.clone());
            if let Ok(mut merged) = serde_json::from_value::<ContactConfig>(val) {
                merged.items = state.contact.items.clone();
                merged.active_item_id = state.contact.active_item_id.clone();
                merged.trigger = state.contact.trigger.clone();
                merged.r#loop = false;
                next.contact = merged;
            }
        }
    }
    normalize_state(next)
}
