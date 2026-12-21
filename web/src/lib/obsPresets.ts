import { hexToRgba } from "./themeDefaults";
import type {
  Justification,
  ObsAnimationKind,
  ObsBgMode,
  ObsCardVariant,
  ObsOverlayStyle,
  ObsPosition,
  ObsPreset,
  ObsSettings,
} from "../types";

export { hexToRgba };

export const OBS_POSITIONS: ObsPosition[] = [
  "bottom_third",
  "bottom_left",
  "bottom_right",
  "top_third",
  "top_left",
  "top_right",
  "full_overlay",
];

export const OBS_POSITION_LABELS: Record<ObsPosition, string> = {
  bottom_third: "Lower Third",
  bottom_left: "Bottom Left",
  bottom_right: "Bottom Right",
  top_third: "Top Third",
  top_left: "Top Left",
  top_right: "Top Right",
  full_overlay: "Full Overlay",
};

export const OBS_CARD_VARIANTS: ObsCardVariant[] = [
  "accent_bar",
  "glass_card",
  "gradient_banner",
  "split_badge",
  "floating_outline",
  "broadcast_ticker",
];

export const OBS_VARIANT_LABELS: Record<ObsCardVariant, string> = {
  accent_bar: "Accent Bar",
  glass_card: "Frosted Glass",
  gradient_banner: "Gradient Banner",
  split_badge: "Split Badge",
  floating_outline: "Floating Outline",
  broadcast_ticker: "Broadcast Ticker",
};

export const OBS_ANIMATIONS: ObsAnimationKind[] = [
  "slide_up",
  "slide_left",
  "fade",
  "zoom_soft",
  "none",
];

export const OBS_ANIMATION_LABELS: Record<ObsAnimationKind, string> = {
  slide_up: "Slide Up",
  slide_left: "Slide Left",
  fade: "Soft Fade",
  zoom_soft: "Zoom Soft",
  none: "None",
};

const VALID_POSITIONS = new Set<ObsPosition>(OBS_POSITIONS);
const VALID_VARIANTS = new Set<ObsCardVariant>(OBS_CARD_VARIANTS);
const VALID_ANIMATIONS = new Set<ObsAnimationKind>(OBS_ANIMATIONS);
const VALID_JUSTIFICATIONS = new Set<Justification>(["left", "center", "right"]);

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export const DEFAULT_OBS_STYLE: ObsOverlayStyle = {
  preset_id: "sapphire_accent",
  variant: "accent_bar",
  animation: "slide_up",
  max_width_pct: 82,
  edge_margin_px: 40,
  padding_x_px: 30,
  padding_y_px: 20,
  border_radius_px: 16,
  text_align: "left",
  bg_color: "#09111e",
  bg_color_secondary: "#0f172a",
  bg_opacity: 0.88,
  backdrop_blur_px: 12,
  border_width_px: 1,
  border_color: "#ffffff",
  border_opacity: 0.14,
  accent_color: "#38bdf8",
  accent_width_px: 5,
  show_header_badge: true,
  header_uppercase: true,
  header_bg_color: "#0ea5e9",
  header_bg_opacity: 0.22,
  header_text_color: "#7dd3fc",
  header_font_size_px: 15,
  primary_font: "",
  primary_font_size_px: 34,
  primary_color: "#ffffff",
  primary_weight: 700,
  secondary_font: "",
  secondary_font_size_px: 22,
  secondary_color: "#cbd5e1",
  text_shadow: true,
  text_outline_px: 0,
  text_outline_color: "#000000",
  show_copyright: false,
};

export const DEFAULT_SONG_OBS_STYLE: ObsOverlayStyle = {
  preset_id: "worship_2line_bar",
  variant: "glass_card",
  animation: "fade",
  max_width_pct: 90,
  edge_margin_px: 36,
  padding_x_px: 32,
  padding_y_px: 14,
  border_radius_px: 16,
  text_align: "center",
  bg_color: "#090d16",
  bg_color_secondary: "#131c2e",
  bg_opacity: 0.8,
  backdrop_blur_px: 14,
  border_width_px: 1,
  border_color: "#ffffff",
  border_opacity: 0.14,
  accent_color: "#38bdf8",
  accent_width_px: 0,
  show_header_badge: false,
  header_uppercase: true,
  header_bg_color: "#090d16",
  header_bg_opacity: 0.72,
  header_text_color: "#fde047",
  header_font_size_px: 18,
  primary_font: "",
  primary_font_size_px: 38,
  primary_color: "#ffffff",
  primary_weight: 700,
  secondary_font: "",
  secondary_font_size_px: 24,
  secondary_color: "#e2e8f0",
  text_shadow: true,
  text_outline_px: 0,
  text_outline_color: "#000000",
  show_copyright: false,
};

export function normalizeObsStyle(raw?: Partial<ObsOverlayStyle> | null): ObsOverlayStyle {
  const r = raw ?? {};
  return {
    preset_id: typeof r.preset_id === "string" && r.preset_id.trim() ? r.preset_id.trim() : DEFAULT_OBS_STYLE.preset_id,
    variant: r.variant && VALID_VARIANTS.has(r.variant) ? r.variant : DEFAULT_OBS_STYLE.variant,
    animation: r.animation && VALID_ANIMATIONS.has(r.animation) ? r.animation : DEFAULT_OBS_STYLE.animation,
    max_width_pct: clampNum(r.max_width_pct, 50, 100, DEFAULT_OBS_STYLE.max_width_pct),
    edge_margin_px: clampNum(r.edge_margin_px, 12, 140, DEFAULT_OBS_STYLE.edge_margin_px),
    padding_x_px: clampNum(r.padding_x_px, 8, 96, DEFAULT_OBS_STYLE.padding_x_px),
    padding_y_px: clampNum(r.padding_y_px, 6, 72, DEFAULT_OBS_STYLE.padding_y_px),
    border_radius_px: clampNum(r.border_radius_px, 0, 48, DEFAULT_OBS_STYLE.border_radius_px),
    text_align: r.text_align && VALID_JUSTIFICATIONS.has(r.text_align) ? r.text_align : DEFAULT_OBS_STYLE.text_align,
    bg_color: typeof r.bg_color === "string" && r.bg_color.trim() ? r.bg_color.trim() : DEFAULT_OBS_STYLE.bg_color,
    bg_color_secondary:
      typeof r.bg_color_secondary === "string" && r.bg_color_secondary.trim()
        ? r.bg_color_secondary.trim()
        : DEFAULT_OBS_STYLE.bg_color_secondary,
    bg_opacity: clampNum(r.bg_opacity, 0, 1, DEFAULT_OBS_STYLE.bg_opacity),
    backdrop_blur_px: clampNum(r.backdrop_blur_px, 0, 40, DEFAULT_OBS_STYLE.backdrop_blur_px),
    border_width_px: clampNum(r.border_width_px, 0, 8, DEFAULT_OBS_STYLE.border_width_px),
    border_color:
      typeof r.border_color === "string" && r.border_color.trim()
        ? r.border_color.trim()
        : DEFAULT_OBS_STYLE.border_color,
    border_opacity: clampNum(r.border_opacity, 0, 1, DEFAULT_OBS_STYLE.border_opacity),
    accent_color:
      typeof r.accent_color === "string" && r.accent_color.trim()
        ? r.accent_color.trim()
        : DEFAULT_OBS_STYLE.accent_color,
    accent_width_px: clampNum(r.accent_width_px, 0, 16, DEFAULT_OBS_STYLE.accent_width_px),
    show_header_badge:
      typeof r.show_header_badge === "boolean" ? r.show_header_badge : DEFAULT_OBS_STYLE.show_header_badge,
    header_uppercase:
      typeof r.header_uppercase === "boolean" ? r.header_uppercase : DEFAULT_OBS_STYLE.header_uppercase,
    header_bg_color:
      typeof r.header_bg_color === "string" && r.header_bg_color.trim()
        ? r.header_bg_color.trim()
        : DEFAULT_OBS_STYLE.header_bg_color,
    header_bg_opacity: clampNum(r.header_bg_opacity, 0, 1, DEFAULT_OBS_STYLE.header_bg_opacity),
    header_text_color:
      typeof r.header_text_color === "string" && r.header_text_color.trim()
        ? r.header_text_color.trim()
        : DEFAULT_OBS_STYLE.header_text_color,
    header_font_size_px: clampNum(r.header_font_size_px, 10, 42, DEFAULT_OBS_STYLE.header_font_size_px),
    primary_font: typeof r.primary_font === "string" ? r.primary_font.trim() : DEFAULT_OBS_STYLE.primary_font,
    primary_font_size_px: clampNum(r.primary_font_size_px, 16, 88, DEFAULT_OBS_STYLE.primary_font_size_px),
    primary_color:
      typeof r.primary_color === "string" && r.primary_color.trim()
        ? r.primary_color.trim()
        : DEFAULT_OBS_STYLE.primary_color,
    primary_weight: clampNum(r.primary_weight, 400, 900, DEFAULT_OBS_STYLE.primary_weight),
    secondary_font: typeof r.secondary_font === "string" ? r.secondary_font.trim() : DEFAULT_OBS_STYLE.secondary_font,
    secondary_font_size_px: clampNum(r.secondary_font_size_px, 12, 64, DEFAULT_OBS_STYLE.secondary_font_size_px),
    secondary_color:
      typeof r.secondary_color === "string" && r.secondary_color.trim()
        ? r.secondary_color.trim()
        : DEFAULT_OBS_STYLE.secondary_color,
    text_shadow: typeof r.text_shadow === "boolean" ? r.text_shadow : DEFAULT_OBS_STYLE.text_shadow,
    text_outline_px: clampNum(r.text_outline_px, 0, 8, DEFAULT_OBS_STYLE.text_outline_px),
    text_outline_color:
      typeof r.text_outline_color === "string" && r.text_outline_color.trim()
        ? r.text_outline_color.trim()
        : DEFAULT_OBS_STYLE.text_outline_color,
    show_copyright: typeof r.show_copyright === "boolean" ? r.show_copyright : DEFAULT_OBS_STYLE.show_copyright,
  };
}

export const CURATED_OBS_PRESETS: ObsPreset[] = [
  {
    id: "worship_2line_bar",
    name: "Worship 2-Line Broadcast Bar",
    description: "Translucent dark lower-third bar locked to 2 crisp lyric lines",
    position: "bottom_third",
    style: normalizeObsStyle({
      ...DEFAULT_SONG_OBS_STYLE,
    }),
  },
  {
    id: "sapphire_accent",
    name: "Sapphire Broadcast Accent",
    description: "Deep slate lower-third with crisp sky-blue stripe",
    position: "bottom_third",
    style: normalizeObsStyle({
      preset_id: "sapphire_accent",
      variant: "accent_bar",
      animation: "slide_up",
      accent_color: "#38bdf8",
      accent_width_px: 5,
      bg_color: "#09111e",
      bg_color_secondary: "#0f172a",
      bg_opacity: 0.88,
      backdrop_blur_px: 12,
      text_align: "left",
    }),
  },
  {
    id: "frosted_glass",
    name: "Frosted Glass Pill",
    description: "Translucent dark glass with 18px blur & edge glow",
    position: "bottom_third",
    style: normalizeObsStyle({
      preset_id: "frosted_glass",
      variant: "glass_card",
      animation: "fade",
      max_width_pct: 78,
      padding_x_px: 34,
      padding_y_px: 22,
      border_radius_px: 24,
      text_align: "center",
      bg_color: "#0b1120",
      bg_color_secondary: "#1e293b",
      bg_opacity: 0.56,
      backdrop_blur_px: 18,
      border_width_px: 1,
      border_color: "#e2e8f0",
      border_opacity: 0.24,
      accent_color: "#60a5fa",
      accent_width_px: 0,
      header_bg_color: "#ffffff",
      header_bg_opacity: 0.14,
      header_text_color: "#f8fafc",
    }),
  },
  {
    id: "royal_gold",
    name: "Royal Gold Sanctuary",
    description: "Espresso-navy gradient banner with warm gold badge",
    position: "bottom_third",
    style: normalizeObsStyle({
      preset_id: "royal_gold",
      variant: "gradient_banner",
      animation: "slide_up",
      max_width_pct: 84,
      border_radius_px: 16,
      text_align: "center",
      bg_color: "#0f172a",
      bg_color_secondary: "#2c1d0b",
      bg_opacity: 0.92,
      backdrop_blur_px: 10,
      border_color: "#fbbf24",
      border_opacity: 0.28,
      accent_color: "#fbbf24",
      accent_width_px: 3,
      header_bg_color: "#fbbf24",
      header_bg_opacity: 0.94,
      header_text_color: "#1c1204",
      secondary_color: "#fde68a",
    }),
  },
  {
    id: "split_badge",
    name: "Split Badge Pro",
    description: "Floating solid accent header pill docked atop card",
    position: "bottom_third",
    style: normalizeObsStyle({
      preset_id: "split_badge",
      variant: "split_badge",
      animation: "slide_up",
      max_width_pct: 80,
      padding_x_px: 28,
      padding_y_px: 20,
      border_radius_px: 14,
      text_align: "left",
      bg_color: "#0b1222",
      bg_color_secondary: "#131e36",
      bg_opacity: 0.9,
      backdrop_blur_px: 10,
      border_color: "#38bdf8",
      border_opacity: 0.26,
      accent_color: "#0284c7",
      accent_width_px: 4,
      header_bg_color: "#0284c7",
      header_bg_opacity: 0.98,
      header_text_color: "#ffffff",
      header_font_size_px: 15,
    }),
  },
  {
    id: "cinema_outline",
    name: "Cinema Floating Subtitle",
    description: "Transparent camera subtitle with crisp outline & shadow",
    position: "bottom_third",
    style: normalizeObsStyle({
      preset_id: "cinema_outline",
      variant: "floating_outline",
      animation: "fade",
      max_width_pct: 86,
      edge_margin_px: 48,
      padding_x_px: 24,
      padding_y_px: 12,
      border_radius_px: 12,
      text_align: "center",
      bg_color: "#000000",
      bg_color_secondary: "#000000",
      bg_opacity: 0,
      backdrop_blur_px: 0,
      border_width_px: 0,
      border_opacity: 0,
      accent_color: "#fde047",
      accent_width_px: 0,
      header_bg_color: "#090d16",
      header_bg_opacity: 0.72,
      header_text_color: "#fde047",
      primary_font_size_px: 38,
      secondary_font_size_px: 25,
      secondary_color: "#fde68a",
      text_shadow: true,
      text_outline_px: 3,
      text_outline_color: "#000000",
    }),
  },
  {
    id: "emerald_ribbon",
    name: "Emerald Worship Ribbon",
    description: "Deep forest slate lower-third with mint emerald stripe",
    position: "bottom_third",
    style: normalizeObsStyle({
      preset_id: "emerald_ribbon",
      variant: "accent_bar",
      animation: "slide_left",
      max_width_pct: 82,
      border_radius_px: 14,
      text_align: "left",
      bg_color: "#051915",
      bg_color_secondary: "#0b2922",
      bg_opacity: 0.9,
      backdrop_blur_px: 12,
      border_color: "#34d399",
      border_opacity: 0.2,
      accent_color: "#34d399",
      accent_width_px: 6,
      header_bg_color: "#10b981",
      header_bg_opacity: 0.24,
      header_text_color: "#6ee7b7",
      secondary_color: "#d1fae5",
    }),
  },
  {
    id: "crimson_velvet",
    name: "Crimson Velvet Editorial",
    description: "Burgundy obsidian gradient with rose-gold highlight",
    position: "bottom_third",
    style: normalizeObsStyle({
      preset_id: "crimson_velvet",
      variant: "gradient_banner",
      animation: "slide_up",
      max_width_pct: 82,
      border_radius_px: 18,
      text_align: "center",
      bg_color: "#18090f",
      bg_color_secondary: "#4c0519",
      bg_opacity: 0.9,
      backdrop_blur_px: 12,
      border_color: "#fda4af",
      border_opacity: 0.24,
      accent_color: "#fda4af",
      accent_width_px: 3,
      header_bg_color: "#be123c",
      header_bg_opacity: 0.9,
      header_text_color: "#fff1f2",
      secondary_color: "#fecdd3",
    }),
  },
  {
    id: "compact_corner",
    name: "Compact Corner Lower-Left",
    description: "56% lower-left glass card keeping speaker unblocked",
    position: "bottom_left",
    style: normalizeObsStyle({
      preset_id: "compact_corner",
      variant: "glass_card",
      animation: "slide_left",
      max_width_pct: 56,
      edge_margin_px: 36,
      padding_x_px: 24,
      padding_y_px: 16,
      border_radius_px: 18,
      text_align: "left",
      bg_color: "#090d16",
      bg_color_secondary: "#172033",
      bg_opacity: 0.72,
      backdrop_blur_px: 14,
      border_width_px: 1,
      border_color: "#93c5fd",
      border_opacity: 0.25,
      accent_color: "#60a5fa",
      accent_width_px: 4,
      header_bg_color: "#2563eb",
      header_bg_opacity: 0.28,
      header_text_color: "#bfdbfe",
      header_font_size_px: 13,
      primary_font_size_px: 28,
      secondary_font_size_px: 18,
    }),
  },
  {
    id: "broadcast_ticker",
    name: "Broadcast Ticker Bar",
    description: "Sleek compact horizontal strip across the lower edge",
    position: "bottom_third",
    style: normalizeObsStyle({
      preset_id: "broadcast_ticker",
      variant: "broadcast_ticker",
      animation: "slide_up",
      max_width_pct: 96,
      edge_margin_px: 20,
      padding_x_px: 26,
      padding_y_px: 12,
      border_radius_px: 10,
      text_align: "left",
      bg_color: "#070b14",
      bg_color_secondary: "#0f172a",
      bg_opacity: 0.92,
      backdrop_blur_px: 10,
      border_width_px: 1,
      border_color: "#38bdf8",
      border_opacity: 0.22,
      accent_color: "#38bdf8",
      accent_width_px: 4,
      header_bg_color: "#38bdf8",
      header_bg_opacity: 0.92,
      header_text_color: "#04121f",
      header_font_size_px: 14,
      primary_font_size_px: 26,
      secondary_font_size_px: 18,
    }),
  },
  {
    id: "full_takeover",
    name: "Full-Screen Frosted Takeover",
    description: "Centered large frosted glass scripture & worship card",
    position: "full_overlay",
    style: normalizeObsStyle({
      preset_id: "full_takeover",
      variant: "glass_card",
      animation: "zoom_soft",
      max_width_pct: 84,
      edge_margin_px: 56,
      padding_x_px: 48,
      padding_y_px: 36,
      border_radius_px: 26,
      text_align: "center",
      bg_color: "#070b14",
      bg_color_secondary: "#131c31",
      bg_opacity: 0.74,
      backdrop_blur_px: 20,
      border_width_px: 1,
      border_color: "#ffffff",
      border_opacity: 0.2,
      accent_color: "#6366f1",
      accent_width_px: 0,
      header_bg_color: "#6366f1",
      header_bg_opacity: 0.3,
      header_text_color: "#c7d2fe",
      header_font_size_px: 17,
      primary_font_size_px: 44,
      secondary_font_size_px: 28,
      secondary_color: "#e2e8f0",
    }),
  },
];

export function findObsPreset(
  presetId: string | null | undefined,
  customPresets?: ObsPreset[] | null
): ObsPreset | undefined {
  const clean = (presetId ?? "").trim();
  if (!clean) return undefined;
  const fromCustom = (customPresets ?? []).find((p) => p.id === clean);
  if (fromCustom) return fromCustom;
  return CURATED_OBS_PRESETS.find((p) => p.id === clean);
}

export function applyObsPreset(obs: ObsSettings, preset: ObsPreset): ObsSettings {
  return applyObsPresetToProfile(obs, preset, "verse");
}

export function applyObsPresetToProfile(
  obs: ObsSettings,
  preset: ObsPreset,
  target: "verse" | "song"
): ObsSettings {
  const nextPos =
    preset.position && VALID_POSITIONS.has(preset.position)
      ? preset.position
      : target === "song"
        ? obs.song_position ?? obs.position
        : obs.position;
  const nextStyle = normalizeObsStyle({
    ...preset.style,
    preset_id: preset.id,
  });
  if (target === "song") {
    return {
      ...obs,
      song_separate: true,
      song_position: nextPos,
      song_style: nextStyle,
    };
  }
  return {
    ...obs,
    position: nextPos,
    style: nextStyle,
  };
}

export function resolveEffectiveObsForMode(
  obs: ObsSettings,
  modeType: "verse" | "lyrics"
): ObsSettings {
  const songMaxLines =
    typeof obs.song_max_lines === "number" && Number.isFinite(obs.song_max_lines)
      ? Math.max(0, Math.min(8, Math.round(obs.song_max_lines)))
      : 2;
  const useSongProfile = modeType === "lyrics" && obs.song_separate !== false;
  if (useSongProfile) {
    return {
      ...obs,
      position:
        obs.song_position && VALID_POSITIONS.has(obs.song_position)
          ? obs.song_position
          : obs.position,
      show_secondary:
        typeof obs.song_show_secondary === "boolean"
          ? obs.song_show_secondary
          : false,
      song_max_lines: songMaxLines,
      style: normalizeObsStyle(obs.song_style ?? DEFAULT_SONG_OBS_STYLE),
      custom_presets: obs.custom_presets ?? [],
    };
  }
  return {
    ...obs,
    song_max_lines: songMaxLines,
    style: normalizeObsStyle(obs.style),
    custom_presets: obs.custom_presets ?? [],
  };
}

export function parseObsFilterMode(search: string): "all" | "verse" | "song" {
  if (!search) return "all";
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const only = params.get("only")?.trim().toLowerCase();
  if (only === "song" || only === "lyrics") return "song";
  if (only === "verse" || only === "bible") return "verse";
  return "all";
}

export function parseObsLinesOverride(search: string): number | null {
  if (!search) return null;
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const raw = params.get("lines")?.trim();
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(8, Math.round(n)));
}

export function resolveObsOverlayParams(
  obs: ObsSettings,
  search: string,
  modeType: "verse" | "lyrics" = "verse"
): ObsSettings {
  let effective: ObsSettings = resolveEffectiveObsForMode(obs, modeType);

  if (!search) {
    return effective;
  }

  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const presetParam = params.get("preset")?.trim();
  if (presetParam) {
    const matched = findObsPreset(presetParam, effective.custom_presets);
    if (matched) {
      effective = applyObsPreset(effective, matched);
    }
  }

  const bgParam = params.get("bg")?.trim() as ObsBgMode | undefined;
  if (bgParam === "transparent" || bgParam === "green_screen") {
    effective = { ...effective, bg_mode: bgParam };
  }

  const posParam = params.get("pos")?.trim() as ObsPosition | undefined;
  if (posParam && VALID_POSITIONS.has(posParam)) {
    effective = { ...effective, position: posParam };
  }

  const linesParam = parseObsLinesOverride(search);
  if (linesParam !== null) {
    effective = { ...effective, song_max_lines: linesParam };
  }

  const secParam = params.get("sec")?.trim().toLowerCase();
  if (secParam === "1" || secParam === "true") {
    effective = { ...effective, show_secondary: true };
  } else if (secParam === "0" || secParam === "false") {
    effective = { ...effective, show_secondary: false };
  }

  return effective;
}

export interface ObsSongDisplayLines {
  primaryLines: string[];
  secondaryLines: string[];
  strictLineCap: boolean;
}

function splitCleanLyricLines(raw?: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .filter(
      (line, idx, arr) =>
        !(
          idx === 0 &&
          arr.length > 1 &&
          /^\[?\s*(?:verse|chorus|pallavi|charanam|anupallavi|bridge|pre-?chorus|tag|outro|intro)(?:\s+\d+)?\s*:?\]?$/i.test(
            line
          )
        )
    );
}

/**
 * Resolves exact primary/secondary line arrays to display in the OBS overlay
 * so Song mode respects `song_max_lines` strictly without overflowing into extra lines.
 */
export function buildObsSongDisplayLines(opts: {
  primary: string;
  secondary?: string | null;
  obsPrimary?: string | null;
  obsSecondary?: string | null;
  title: string;
  isTitleSlide?: boolean;
  songMaxLines: number;
  showSecondary: boolean;
  linesOverrideApplied?: boolean;
}): ObsSongDisplayLines {
  const maxLines = Math.max(0, Math.min(8, Math.round(opts.songMaxLines)));
  if (opts.isTitleSlide) {
    const cleanTitle = (opts.obsPrimary || opts.primary || opts.title || "").trim();
    const cleanSub = opts.showSecondary ? (opts.obsSecondary ?? opts.secondary ?? "").trim() : "";
    if (maxLines === 0) {
      return {
        primaryLines: cleanTitle ? [cleanTitle] : [],
        secondaryLines: cleanSub ? [cleanSub] : [],
        strictLineCap: false,
      };
    }
    return {
      primaryLines: cleanTitle ? [cleanTitle] : [],
      secondaryLines: cleanSub && maxLines >= 2 ? [cleanSub] : [],
      strictLineCap: true,
    };
  }

  if (maxLines === 0) {
    const pLines = splitCleanLyricLines(opts.primary);
    const sLines = opts.showSecondary ? splitCleanLyricLines(opts.secondary) : [];
    return {
      primaryLines: pLines,
      secondaryLines: sLines,
      strictLineCap: false,
    };
  }

  const useServerSlice = !opts.linesOverrideApplied && Boolean((opts.obsPrimary ?? "").trim());
  const srcPrimary = useServerSlice ? (opts.obsPrimary ?? "") : opts.primary;
  const srcSecondary = opts.showSecondary
    ? useServerSlice
      ? (opts.obsSecondary ?? "")
      : (opts.secondary ?? "")
    : "";

  const pLines = splitCleanLyricLines(srcPrimary);
  const sLines = opts.showSecondary ? splitCleanLyricLines(srcSecondary) : [];
  const hasBilingual = opts.showSecondary && sLines.length >= 1 && maxLines >= 2;

  const pLimit = hasBilingual ? Math.max(1, Math.floor(maxLines / 2)) : maxLines;
  const sLimit = hasBilingual ? Math.max(1, maxLines - pLimit) : 0;

  return {
    primaryLines: pLines.slice(0, pLimit),
    secondaryLines: sLines.slice(0, sLimit),
    strictLineCap: true,
  };
}

export function buildObsSceneUrl(
  baseObsUrl: string,
  opts?: { presetId?: string; bg?: ObsBgMode; pos?: ObsPosition; only?: "verse" | "song" }
): string {
  const cleanBase = (baseObsUrl || "/obs").split("?")[0];
  const params = new URLSearchParams();
  if (opts?.only) params.set("only", opts.only);
  if (opts?.presetId?.trim()) params.set("preset", opts.presetId.trim());
  if (opts?.bg) params.set("bg", opts.bg);
  if (opts?.pos) params.set("pos", opts.pos);
  const qs = params.toString();
  return qs ? `${cleanBase}?${qs}` : cleanBase;
}
