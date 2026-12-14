import type { ThemePreset } from "../types";

export const DEFAULT_THEME_PRESET: ThemePreset = {
  theme_name: "Full screen - Horizontal",
  theme_description: "Full screen dual translation horizontal layout",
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
  line_height: "",
  justification: "center",
  header_left: 520,
  header_top: 26,
  header_right: 1400,
  header_bottom: 94,
  header_auto_width: true,
  header_font: "Baloo Thambi",
  header_font_size: 38,
  header_bg_color: "#ffffff",
  header_bg_opacity: 0.94,
  header_text_color: "#111827",
  header_radius: 14,
  primary_font: "",
  secondary_font: "",
  font_weight: 700,
  min_font_size: 22,
  letter_spacing: 0,
  outline_width: 4,
  outline_color: "#000000",
  shadow_blur: 14,
  shadow_color: "#000000",
  vertical_align: "center",
  proportional_split: true,
  text1_color_override: "",
  text2_color_override: "",
  box_bg_color: "#000000",
  box_bg_opacity: 0.72,
  box_border_color: "#ffffff",
  box_border_width: 3,
  box_radius: 16,
  background_override: "",
  overlay_scrim_opacity: 0,
};

export function normalizeThemePreset(raw?: Partial<ThemePreset> | null): ThemePreset {
  return {
    ...DEFAULT_THEME_PRESET,
    ...(raw ?? {}),
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || "#000000").replace("#", "").trim();
  const a = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) || 0;
    const g = parseInt(clean[1] + clean[1], 16) || 0;
    const b = parseInt(clean[2] + clean[2], 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  return hex || `rgba(0, 0, 0, ${a})`;
}

export const STUDIO_THEME_TEMPLATES: ThemePreset[] = [
  {
    ...DEFAULT_THEME_PRESET,
    theme_name: "GloryCast Bold Dual",
    theme_description: "Clean Baloo Thambi dual-translation presentation",
  },
  {
    ...DEFAULT_THEME_PRESET,
    theme_name: "Lower-Third Sanctuary",
    theme_description: "Translucent dark sanctuary bar pinned near bottom",
    content1_left: 90,
    content1_top: 720,
    content1_right: 1830,
    content1_bottom: 880,
    content2_left: 90,
    content2_top: 885,
    content2_right: 1830,
    content2_bottom: 1020,
    header_left: 90,
    header_top: 638,
    header_right: 760,
    header_bottom: 706,
    header_auto_width: true,
    header_bg_color: "#0f172a",
    header_text_color: "#e2e8f0",
    enable_black_box: true,
    box_bg_color: "#020617",
    box_bg_opacity: 0.78,
    max_font_size: 62,
  },
  {
    ...DEFAULT_THEME_PRESET,
    theme_name: "Sapphire Worship Gradient",
    theme_description: "Deep navy-indigo gradient with gold secondary text",
    background_override: "linear-gradient(135deg, #090d16 0%, #172554 50%, #1e1b4b 100%)",
    overlay_scrim_opacity: 0.25,
    header_bg_color: "#fef3c7",
    header_text_color: "#1e1b4b",
    text2_color_override: "#fde68a",
  },
  {
    ...DEFAULT_THEME_PRESET,
    theme_name: "Split 2-Column Side by Side",
    theme_description: "Left primary script, right secondary translation",
    content1_left: 110,
    content1_top: 170,
    content1_right: 920,
    content1_bottom: 930,
    content2_left: 1000,
    content2_top: 170,
    content2_right: 1810,
    content2_bottom: 930,
    proportional_split: false,
  },
  {
    ...DEFAULT_THEME_PRESET,
    theme_name: "Framed Sanctuary Card",
    theme_description: "Soft white-bordered translucent card in center",
    content1_left: 160,
    content1_top: 190,
    content1_right: 1760,
    content1_bottom: 570,
    content2_left: 160,
    content2_top: 590,
    content2_right: 1760,
    content2_bottom: 920,
    enable_black_box: true,
    enable_border: true,
    box_bg_color: "#0f172a",
    box_bg_opacity: 0.72,
    box_border_color: "#93c5fd",
    box_border_width: 2,
    box_radius: 22,
  },
  {
    ...DEFAULT_THEME_PRESET,
    theme_name: "Shorts Vertical 9:16",
    theme_description: "Centered vertical crop for livestream reels/shorts",
    content1_left: 690,
    content1_top: 160,
    content1_right: 1230,
    content1_bottom: 560,
    content2_left: 690,
    content2_top: 580,
    content2_right: 1230,
    content2_bottom: 960,
    max_font_size: 56,
  },
];
