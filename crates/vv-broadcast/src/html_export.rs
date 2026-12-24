use std::fs;
use std::path::Path;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;

use crate::models::{
    ContactPosition, LogoShape, LowerThirdLayoutVariant, LowerThirdPosition, StudioState,
    TickerSeparator,
};

fn escape_html(raw: &str) -> String {
    raw.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn file_to_data_url(path: &Path, mime: &str) -> String {
    match fs::read(path) {
        Ok(bytes) => format!("data:{};base64,{}", mime, STANDARD.encode(bytes)),
        Err(_) => String::new(),
    }
}

pub fn build_standalone_html_bundle(
    state: &StudioState,
    public_dir: &Path,
    logos_dir: &Path,
    fonts_dir: &Path,
) -> String {
    let theme = &state.theme;
    let ticker = &state.ticker;
    let lower_third = &state.lower_third;
    let contact = &state.contact;

    let custom_font_css: String = state
        .custom_fonts
        .iter()
        .filter_map(|f| {
            let mime = match f.format.as_str() {
                "opentype" => "font/otf",
                "woff2" => "font/woff2",
                "woff" => "font/woff",
                _ => "font/ttf",
            };
            let fname = Path::new(&f.url).file_name()?;
            let data_url = file_to_data_url(&fonts_dir.join(fname), mime);
            if data_url.is_empty() {
                return None;
            }
            Some(format!(
                r#"@font-face {{ font-family: "{}"; src: url("{}") format("{}"); font-weight: 100 900; font-style: normal; font-display: block; }}"#,
                escape_html(&f.family),
                data_url,
                escape_html(&f.format)
            ))
        })
        .collect::<Vec<_>>()
        .join("\n  ");

    let active_lt = lower_third
        .items
        .iter()
        .find(|i| lower_third.active_item_id.as_deref() == Some(i.id.as_str()))
        .or_else(|| lower_third.items.first());
    let active_contact = contact
        .items
        .iter()
        .find(|i| contact.active_item_id.as_deref() == Some(i.id.as_str()))
        .or_else(|| contact.items.first());

    let logo_id = active_lt.map(|i| i.logo_id.as_str()).unwrap_or("");
    let logo_asset = state
        .logos
        .iter()
        .find(|l| l.id == logo_id)
        .or_else(|| state.logos.first());

    let logo_data_url = match logo_asset {
        Some(asset) if asset.url.starts_with("/assets/") => {
            let rel = asset.url.trim_start_matches('/');
            file_to_data_url(&public_dir.join(rel), "image/png")
        }
        Some(asset) if asset.url.starts_with("/uploads/logos/") => {
            if let Some(fname) = Path::new(&asset.url).file_name() {
                file_to_data_url(&logos_dir.join(fname), "image/png")
            } else {
                String::new()
            }
        }
        _ => String::new(),
    };

    let sep_char = match ticker.separator {
        TickerSeparator::Cross => "✝",
        TickerSeparator::Diamond => "◆",
        TickerSeparator::Bar => "|",
        TickerSeparator::Dot => "•",
    };
    let ticker_line = ticker
        .items
        .iter()
        .filter(|i| i.enabled && !i.text.trim().is_empty())
        .map(|i| i.text.trim())
        .collect::<Vec<_>>()
        .join(&format!("   {}   ", sep_char));

    let bottom_clearance = if ticker.visible {
        ticker.height_px + ticker.bottom_offset_px + 20.0
    } else {
        42.0
    };

    let cs = &contact.style;
    let c_bg1 = if cs.layer.use_custom_colors {
        &cs.layer.bg_primary
    } else {
        &theme.bg_primary
    };
    let c_bg2 = if cs.layer.use_custom_colors {
        &cs.layer.bg_secondary
    } else {
        &theme.bg_secondary
    };
    let c_acc2 = if cs.layer.use_custom_colors {
        &cs.layer.accent_secondary
    } else {
        &theme.accent_secondary
    };
    let c_text1 = if cs.layer.use_custom_colors {
        &cs.layer.text_primary
    } else {
        &theme.text_primary
    };
    let c_radius = if cs.layer.border_radius_px >= 0.0 {
        cs.layer.border_radius_px
    } else {
        theme.border_radius_px
    };

    let c_is_top = matches!(
        contact.position,
        ContactPosition::TopLeft | ContactPosition::TopCenter | ContactPosition::TopRight
    );
    let c_anchor_y = if c_is_top {
        format!("top: {}px;", 42.0 + contact.offset_y)
    } else {
        format!("bottom: {}px;", bottom_clearance - contact.offset_y)
    };
    let c_anchor_x = match contact.position {
        ContactPosition::TopLeft | ContactPosition::BottomLeft => {
            format!("left: {}px;", 48.0 + contact.offset_x)
        }
        ContactPosition::TopRight | ContactPosition::BottomRight => {
            format!("right: {}px;", 48.0 - contact.offset_x)
        }
        ContactPosition::TopCenter | ContactPosition::BottomCenter => {
            format!("left: 50%; transform: translateX(calc(-50% + {}px));", contact.offset_x)
        }
    };

    let ticker_display = if ticker.visible && !ticker_line.is_empty() {
        "flex"
    } else {
        "none"
    };
    let badge_display = if ticker.show_badge { "flex" } else { "none" };
    let lt_layout = match lower_third.layout_variant {
        LowerThirdLayoutVariant::BerachahCard => "berachah_card",
        LowerThirdLayoutVariant::MinimalSplit => "minimal_split",
        LowerThirdLayoutVariant::EditorialBoxes => "editorial_boxes",
        LowerThirdLayoutVariant::OutlineFrame => "outline_frame",
        LowerThirdLayoutVariant::RacingCyber => "racing_cyber",
        LowerThirdLayoutVariant::DiagonalSlash => "diagonal_slash",
        LowerThirdLayoutVariant::BoldShadow => "bold_shadow",
        LowerThirdLayoutVariant::GoldenOrnamental => "golden_ornamental",
        LowerThirdLayoutVariant::LiveCallout => "live_callout",
        LowerThirdLayoutVariant::GlassPillCapsule => "glass_pill_capsule",
        LowerThirdLayoutVariant::NewspaperHeadline => "newspaper_headline",
        LowerThirdLayoutVariant::SidebarDrawer => "sidebar_drawer",
        LowerThirdLayoutVariant::LiquidRibbonTag => "liquid_ribbon_tag",
        LowerThirdLayoutVariant::BerachahFullBanner => "berachah_full_banner",
    };
    let lt_anchor_x = match lower_third.position {
        LowerThirdPosition::BottomLeft => format!("left: {}px;", 48.0 + lower_third.offset_x),
        LowerThirdPosition::BottomRight => format!("right: {}px;", 48.0 - lower_third.offset_x),
        LowerThirdPosition::BottomCenter => {
            format!("left: 50%; transform: translateX(calc(-50% + {}px));", lower_third.offset_x)
        }
    };
    let lt_anchor_y = bottom_clearance - lower_third.offset_y;
    let lt_badge_text = if lower_third.show_badge {
        active_lt.map(|i| i.badge_text.trim()).unwrap_or("")
    } else {
        ""
    };
    let lt_sub_label = if lower_third.show_sub_label {
        active_lt.map(|i| i.sub_label.trim()).unwrap_or("")
    } else {
        ""
    };
    let lt_name_font = if lower_third.name_font_family.trim().is_empty() {
        format!(r#""{}", "{}", system-ui, sans-serif"#, escape_html(&theme.primary_font), escape_html(&theme.tamil_font))
    } else {
        format!(r#""{}", "{}", "{}", system-ui, sans-serif"#, escape_html(lower_third.name_font_family.trim()), escape_html(&theme.primary_font), escape_html(&theme.tamil_font))
    };
    let lt_role_font = if lower_third.role_font_family.trim().is_empty() {
        format!(r#""{}", "{}", system-ui, sans-serif"#, escape_html(&theme.primary_font), escape_html(&theme.tamil_font))
    } else {
        format!(r#""{}", "{}", "{}", system-ui, sans-serif"#, escape_html(lower_third.role_font_family.trim()), escape_html(&theme.primary_font), escape_html(&theme.tamil_font))
    };
    let lt_name_style_italic = if lower_third.name_italic { "italic" } else { "normal" };
    let lt_name_transform = if lower_third.name_uppercase { "uppercase" } else { "none" };
    let lt_role_transform = if lower_third.role_uppercase { "uppercase" } else { "none" };
    let lt_bar_w = lower_third.accent_bar_width_px.max(2.0);
    let lt_bar_w_4 = lt_bar_w.max(4.0);
    let lt_bar_w_3 = lt_bar_w.max(3.0);
    let lt_badge_joined = match (lt_badge_text.is_empty(), lt_sub_label.is_empty()) {
        (false, false) => format!("{} • {}", lt_badge_text, lt_sub_label),
        (false, true) => lt_badge_text.to_string(),
        (true, false) => lt_sub_label.to_string(),
        (true, true) => String::new(),
    };
    let lt_badge_display = if !lt_badge_joined.is_empty() && lt_layout != "live_callout" {
        "inline-block"
    } else {
        "none"
    };
    let lt_callout_display = if lt_layout == "live_callout" { "flex" } else { "none" };
    let lt_callout_label = if lt_badge_text.is_empty() { "LIVE" } else { lt_badge_text };
    let lt_body_pad = if lt_layout == "live_callout" {
        format!("{}px {}px", lower_third.padding_y, lower_third.padding_x)
    } else {
        "0".to_string()
    };
    let lt_display = if lower_third.visible && active_lt.is_some() {
        "block"
    } else {
        "none"
    };
    let lt_logo_radius = if lower_third.logo_shape == LogoShape::Circle {
        "50%"
    } else {
        "14px"
    };
    let marquee_sec = ((1920.0 / ticker.speed_px_per_sec.max(30.0)).round() as i64).max(12);
    let contact_total_sec =
        (contact.in_duration_ms + contact.hold_duration_ms + contact.out_duration_ms) / 1000.0;

    let lt_logo_html = if !logo_data_url.is_empty() && lower_third.logo_shape != LogoShape::None {
        format!(r#"<img src="{}" alt="Logo" />"#, logo_data_url)
    } else {
        String::new()
    };
    let ticker_logo_html = if !logo_data_url.is_empty() && ticker.show_logo_in_badge {
        format!(r#"<img src="{}" alt="" />"#, logo_data_url)
    } else {
        String::new()
    };

    format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Berachah Standalone OBS Overlay</title>
<style>
  {custom_font_css}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{
    width: 1920px;
    height: 1080px;
    overflow: hidden;
    background: transparent;
    font-family: "{p_font}", "{t_font}", system-ui, sans-serif;
    color: {text_primary};
  }}
  .stage {{ position: relative; width: 1920px; height: 1080px; }}
  .ticker {{
    position: absolute;
    left: {t_mx}px;
    right: {t_mx}px;
    bottom: {t_bo}px;
    height: {t_h}px;
    display: {ticker_display};
    align-items: center;
    background: linear-gradient(115deg, {bg1}, {bg2});
    border: {bw}px solid {bc};
    border-top: 3px solid {acc1};
    border-radius: {rad}px;
    overflow: hidden;
    box-shadow: 0 18px 42px rgba(0,0,0,0.45);
  }}
  .ticker-badge {{
    display: {badge_display};
    align-items: center;
    gap: 10px;
    height: 100%;
    padding: 0 22px;
    background: {badge_bg};
    color: {badge_text_color};
    font-weight: 800;
    font-size: 16px;
    letter-spacing: 0.1em;
    flex-shrink: 0;
  }}
  .ticker-badge img {{ width: 32px; height: 32px; border-radius: 50%; background: #fff; }}
  .ticker-viewport {{ flex: 1; overflow: hidden; white-space: nowrap; }}
  .ticker-track {{
    display: inline-block;
    padding-left: 100%;
    font-size: {t_fs}px;
    font-weight: {t_fw};
    animation: marquee {marquee_sec}s linear infinite;
  }}
  @keyframes marquee {{
    0% {{ transform: translate3d(0, 0, 0); }}
    100% {{ transform: translate3d(-100%, 0, 0); }}
  }}
  .lower-third-anchor {{
    position: absolute;
    {lt_anchor_x}
    bottom: {lt_anchor_y}px;
    display: {lt_display};
  }}
  .lower-third {{
    display: inline-flex;
    align-items: center;
    gap: 18px;
    padding: {lt_py}px {lt_px}px;
    background: linear-gradient(135deg, {bg1}, {bg2});
    border: 1px solid rgba(255,255,255,0.2);
    border-left: 6px solid {acc1};
    border-radius: {rad}px;
    box-shadow: 0 22px 48px rgba(0,0,0,0.55);
    animation: slideInUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) both;
  }}
  .lower-third[data-variant="minimal_split"] {{
    background: linear-gradient(90deg, rgba(4,8,18,0.52), rgba(4,8,18,0.18), transparent);
    border: none;
    border-left: 4px solid {acc2};
    box-shadow: none;
    border-radius: 10px;
  }}
  .lower-third[data-variant="minimal_split"] .lt-name {{
    border-bottom: 3px solid {acc1};
    padding-bottom: 5px;
    margin-bottom: 5px;
  }}
  .lower-third[data-variant="editorial_boxes"] {{
    background: transparent;
    border: none;
    box-shadow: none;
    padding: 0;
  }}
  .lower-third[data-variant="editorial_boxes"] .lt-name {{
    display: inline-block;
    background: #f8fafc;
    color: #091326;
    padding: 8px 22px;
    border-left: 6px solid {acc1};
    border-radius: 4px;
    box-shadow: 0 12px 28px rgba(0,0,0,0.45);
  }}
  .lower-third[data-variant="editorial_boxes"] .lt-role {{
    display: inline-block;
    background: linear-gradient(90deg, {acc1}, {acc2});
    color: #fff;
    padding: 5px 18px;
    margin-top: 4px;
    margin-left: 16px;
    border-radius: 4px;
  }}
  .lower-third[data-variant="outline_frame"] {{
    background: rgba(8,16,32,0.52);
    border: 2.5px solid {acc2};
    box-shadow: 0 0 22px rgba(0,0,0,0.45);
  }}
  .lower-third[data-variant="racing_cyber"] {{
    border: 2px solid {acc2};
    clip-path: polygon(0 0, calc(100% - 18px) 0, 100% 18px, 100% 100%, 18px 100%, 0 calc(100% - 18px));
  }}
  .lower-third[data-variant="diagonal_slash"] {{
    transform: skewX(-14deg);
    border-left: 10px solid {acc2};
    border-bottom: 4px solid {acc1};
    border-radius: 0;
  }}
  .lower-third[data-variant="diagonal_slash"] > * {{ transform: skewX(14deg); }}
  .lower-third[data-variant="bold_shadow"] {{
    border: 2.5px solid {acc2};
    box-shadow: {lt_shadow}px {lt_shadow}px 0 {acc1}, 0 18px 36px rgba(0,0,0,0.5);
  }}
  .lower-third[data-variant="glass_pill_capsule"] {{
    border-radius: 999px;
    border: 2px solid {acc2};
    padding: 10px 32px 10px 14px;
  }}
  .lower-third[data-variant="newspaper_headline"] {{
    background: #f8fafc;
    color: #091326;
    border: none;
    border-top: {lt_bar_w_4}px solid {acc1};
    border-bottom: 3px solid #091326;
    border-radius: 2px;
  }}
  .lower-third[data-variant="newspaper_headline"] .lt-role {{ color: #334155; }}
  .lower-third[data-variant="sidebar_drawer"] {{
    border-left: {lt_bar_w}px solid {acc2};
  }}
  .lower-third[data-variant="liquid_ribbon_tag"] {{
    border-bottom: {lt_bar_w_3}px solid {acc1};
  }}
  .lower-third[data-variant="golden_ornamental"] {{
    background: radial-gradient(ellipse at center, rgba(12,15,24,0.82), rgba(20,16,8,0.42) 78%, transparent);
    border: none;
    border-top: 1px solid {acc2};
    border-bottom: 1px solid {acc2};
    box-shadow: none;
    text-align: center;
  }}
  .lower-third[data-variant="live_callout"] {{
    padding: 0;
    overflow: hidden;
    border: 1px solid rgba(255,255,255,0.22);
    border-left: none;
  }}
  .lt-callout-badge {{
    display: {lt_callout_display};
    align-items: center;
    padding: 18px 20px;
    background: linear-gradient(155deg, {badge_bg}, {acc1});
    color: {badge_text_color};
    font-weight: 900;
    font-size: 13px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }}
  .lt-body {{ padding: {lt_body_pad}; }}
  .lower-third img {{
    width: {lt_logo_sz}px;
    height: {lt_logo_sz}px;
    border-radius: {lt_logo_radius};
    background: #fff;
    padding: 2px;
  }}
  .lt-badge {{
    display: {lt_badge_display};
    margin-bottom: 4px;
    padding: 2px 10px;
    border-radius: {lt_badge_rad}px;
    background: {badge_bg};
    color: {badge_text_color};
    font-size: {lt_badge_fs}px;
    font-weight: 800;
    letter-spacing: 0.09em;
    text-transform: uppercase;
  }}
  .lt-name {{
    font-family: {lt_name_font};
    font-size: {lt_name_fs}px;
    font-weight: {lt_name_fw};
    font-style: {lt_name_italic};
    letter-spacing: {lt_name_ls}px;
    text-transform: {lt_name_transform};
    line-height: 1.15;
  }}
  .lt-role {{
    font-family: {lt_role_font};
    font-size: {lt_role_fs}px;
    font-weight: {lt_role_fw};
    letter-spacing: {lt_role_ls}px;
    text-transform: {lt_role_transform};
    color: {text_secondary};
    margin-top: {lt_text_gap}px;
  }}
  .contact-anchor {{
    position: absolute;
    {c_anchor_y}
    {c_anchor_x}
  }}
  .contact {{
    display: none;
    align-items: center;
    gap: 16px;
    padding: {c_py}px {c_px}px;
    background: linear-gradient(135deg, {c_bg1}, {c_bg2});
    border: 1px solid rgba(255,255,255,0.2);
    border-left: 5px solid {c_acc2};
    border-radius: {c_radius}px;
    box-shadow: 0 22px 48px rgba(0,0,0,0.55);
    color: {c_text1};
  }}
  .contact.show {{
    display: flex;
    animation: playOnce {contact_total_sec:.2}s ease both;
  }}
  @keyframes slideInUp {{
    from {{ opacity: 0; transform: translate3d(0, 26px, 0); }}
    to {{ opacity: 1; transform: translate3d(0, 0, 0); }}
  }}
  @keyframes playOnce {{
    0% {{ opacity: 0; transform: translate3d(28px, 0, 0); }}
    10% {{ opacity: 1; transform: translate3d(0, 0, 0); }}
    88% {{ opacity: 1; transform: translate3d(0, 0, 0); }}
    100% {{ opacity: 0; transform: translate3d(20px, 0, 0); }}
  }}
</style>
</head>
<body>
<div class="stage">
  <div class="lower-third-anchor">
    <div class="lower-third" data-variant="{lt_layout}">
      <div class="lt-callout-badge">{lt_callout_label}</div>
      {lt_logo_html}
      <div class="lt-body">
        <div class="lt-badge">{lt_badge_joined}</div>
        <div class="lt-name">{lt_name}</div>
        <div class="lt-role">{lt_role}</div>
      </div>
    </div>
  </div>
  <div class="contact-anchor">
    <div class="contact" id="contactCard">
      <div>
        <div style="font-size:{c_lfs}px;font-weight:800;letter-spacing:0.1em;color:{c_acc2}">{c_label}</div>
        <div style="font-size:{c_nfs}px;font-weight:800;letter-spacing:{c_ls}px">{c_num}</div>
      </div>
    </div>
  </div>
  <div class="ticker">
    <div class="ticker-badge">
      {ticker_logo_html}
      <span>{ticker_badge_label}</span>
    </div>
    <div class="ticker-viewport"><div class="ticker-track">{ticker_line}</div></div>
  </div>
</div>
<script>
  const params = new URLSearchParams(location.search);
  const card = document.getElementById("contactCard");
  function playContactOnce() {{
    card.classList.remove("show");
    void card.offsetWidth;
    card.classList.add("show");
  }}
  if (params.get("autoplay") === "contact") playContactOnce();
  window.addEventListener("keydown", (e) => {{
    if (e.key === "c" || e.key === "C") playContactOnce();
  }});
</script>
</body>
</html>"#,
        custom_font_css = custom_font_css,
        p_font = escape_html(&theme.primary_font),
        t_font = escape_html(&theme.tamil_font),
        text_primary = escape_html(&theme.text_primary),
        text_secondary = escape_html(&theme.text_secondary),
        t_mx = ticker.horizontal_margin_px,
        t_bo = ticker.bottom_offset_px,
        t_h = ticker.height_px,
        ticker_display = ticker_display,
        bg1 = escape_html(&theme.bg_primary),
        bg2 = escape_html(&theme.bg_secondary),
        bw = theme.border_width_px,
        bc = escape_html(&theme.border_color),
        acc1 = escape_html(&theme.accent_primary),
        acc2 = escape_html(&theme.accent_secondary),
        rad = theme.border_radius_px,
        badge_display = badge_display,
        badge_bg = escape_html(&theme.badge_bg),
        badge_text_color = escape_html(&theme.badge_text),
        t_fs = ticker.font_size_px,
        t_fw = ticker.font_weight,
        marquee_sec = marquee_sec,
        lt_anchor_x = lt_anchor_x,
        lt_anchor_y = lt_anchor_y,
        lt_display = lt_display,
        lt_layout = lt_layout,
        lt_callout_display = lt_callout_display,
        lt_callout_label = escape_html(lt_callout_label),
        lt_body_pad = lt_body_pad,
        lt_py = lower_third.padding_y,
        lt_px = lower_third.padding_x,
        lt_logo_sz = lower_third.logo_size_px,
        lt_logo_radius = lt_logo_radius,
        lt_badge_display = lt_badge_display,
        lt_badge_fs = lower_third.badge_font_size_px,
        lt_badge_rad = lower_third.badge_radius_px,
        lt_badge_joined = escape_html(&lt_badge_joined),
        lt_name_font = lt_name_font,
        lt_role_font = lt_role_font,
        lt_name_fs = lower_third.name_font_size_px,
        lt_name_fw = lower_third.name_font_weight,
        lt_name_italic = lt_name_style_italic,
        lt_name_ls = lower_third.name_letter_spacing_px,
        lt_name_transform = lt_name_transform,
        lt_role_fs = lower_third.role_font_size_px,
        lt_role_fw = lower_third.role_font_weight,
        lt_role_ls = lower_third.role_letter_spacing_px,
        lt_role_transform = lt_role_transform,
        lt_text_gap = lower_third.text_gap_px,
        lt_bar_w = lt_bar_w,
        lt_bar_w_4 = lt_bar_w_4,
        lt_bar_w_3 = lt_bar_w_3,
        lt_shadow = lower_third.shadow_depth_px,
        c_anchor_y = c_anchor_y,
        c_anchor_x = c_anchor_x,
        c_py = cs.padding_y,
        c_px = cs.padding_x,
        c_bg1 = escape_html(c_bg1),
        c_bg2 = escape_html(c_bg2),
        c_acc2 = escape_html(c_acc2),
        c_radius = c_radius,
        c_text1 = escape_html(c_text1),
        contact_total_sec = contact_total_sec,
        lt_logo_html = lt_logo_html,
        lt_name = escape_html(active_lt.map(|i| i.name.as_str()).unwrap_or("")),
        lt_role = escape_html(active_lt.map(|i| i.role.as_str()).unwrap_or("")),
        c_lfs = cs.label_font_size_px,
        c_nfs = cs.number_font_size_px,
        c_ls = cs.letter_spacing_px,
        c_label = escape_html(active_contact.map(|i| i.label.as_str()).unwrap_or("")),
        c_num = escape_html(active_contact.map(|i| i.number_text.as_str()).unwrap_or("")),
        ticker_logo_html = ticker_logo_html,
        ticker_badge_label = escape_html(&ticker.badge_text),
        ticker_line = escape_html(&ticker_line),
    )
}
