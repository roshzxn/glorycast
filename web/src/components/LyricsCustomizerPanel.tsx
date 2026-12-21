import React from "react";
import { normalizeThemePreset } from "../lib/themeDefaults";
import type {
  AppConfig,
  Justification,
  LyricsTitleMode,
  ThemePreset,
  VerticalAlign,
} from "../types";

const PRESENTER_LAYOUT_PRESETS: Array<{
  id: string;
  label: string;
  patch: Partial<ThemePreset>;
}> = [
  {
    id: "full_dual",
    label: "Full Dual",
    patch: {
      header_left: 520,
      header_top: 26,
      header_right: 1400,
      header_bottom: 94,
      header_auto_width: true,
      content1_left: 80,
      content1_top: 130,
      content1_right: 1835,
      content1_bottom: 550,
      content2_left: 80,
      content2_top: 550,
      content2_right: 1835,
      content2_bottom: 970,
      proportional_split: true,
    },
  },
  {
    id: "lower_third",
    label: "Lower Third",
    patch: {
      header_left: 90,
      header_top: 638,
      header_right: 760,
      header_bottom: 706,
      header_auto_width: true,
      content1_left: 90,
      content1_top: 720,
      content1_right: 1830,
      content1_bottom: 880,
      content2_left: 90,
      content2_top: 885,
      content2_right: 1830,
      content2_bottom: 1020,
      proportional_split: true,
    },
  },
  {
    id: "top_banner",
    label: "Top Banner",
    patch: {
      header_left: 520,
      header_top: 20,
      header_right: 1400,
      header_bottom: 84,
      header_auto_width: true,
      content1_left: 110,
      content1_top: 96,
      content1_right: 1810,
      content1_bottom: 245,
      content2_left: 110,
      content2_top: 250,
      content2_right: 1810,
      content2_bottom: 390,
      proportional_split: false,
    },
  },
  {
    id: "vertical_cols",
    label: "2-Column",
    patch: {
      header_left: 520,
      header_top: 30,
      header_right: 1400,
      header_bottom: 98,
      header_auto_width: true,
      content1_left: 110,
      content1_top: 150,
      content1_right: 920,
      content1_bottom: 930,
      content2_left: 1000,
      content2_top: 150,
      content2_right: 1810,
      content2_bottom: 930,
      proportional_split: false,
    },
  },
];

const SPLIT_LINE_OPTIONS = [
  { value: 0, label: "Stanza-wise" },
  { value: 1, label: "1 Line" },
  { value: 2, label: "2 Lines" },
  { value: 3, label: "3 Lines" },
  { value: 4, label: "4 Lines" },
];

function isVideoAsset(name: string): boolean {
  const low = name.toLowerCase();
  return low.endsWith(".mp4") || low.endsWith(".webm") || low.endsWith(".mov");
}

export function LyricsCustomizerPanel({
  config,
  themes,
  fonts,
  backgrounds = [],
  expanded,
  onToggleExpanded,
  onSaveConfig,
  onSaveThemes,
  onOpenThemeBuilder,
}: {
  config: AppConfig;
  themes: ThemePreset[];
  fonts: string[];
  backgrounds?: string[];
  expanded: boolean;
  onToggleExpanded: () => void;
  onSaveConfig: (next: AppConfig | ((prev: AppConfig) => AppConfig)) => Promise<unknown>;
  onSaveThemes: (
    next: ThemePreset[] | ((prev: ThemePreset[]) => ThemePreset[]),
    quiet?: boolean
  ) => Promise<void>;
  onOpenThemeBuilder: (themeIndex: number) => void;
}) {
  const activeLyricsIdx = Math.max(
    0,
    Math.min(Math.max(0, themes.length - 1), config.active_lyrics_theme ?? 0)
  );
  const activeTheme = normalizeThemePreset(themes[activeLyricsIdx]);

  const effectiveLines =
    (config.lyrics_lines_per_slide ?? 0) > 0
      ? (config.lyrics_lines_per_slide as number)
      : config.show_lyrics_two_lines
        ? 2
        : 0;

  const fontChoices = Array.from(
    new Set([
      "Baloo Thambi",
      "Baloo Thambi 2",
      "Noto Sans Tamil",
      "Mukta Malar",
      "Cabin",
      "Montserrat",
      ...fonts,
    ])
  );

  function patchLyricsTheme(patch: Partial<ThemePreset>) {
    void onSaveThemes((prev) => {
      const baseList = prev.length > 0 ? prev : [activeTheme];
      const idx = Math.max(
        0,
        Math.min(Math.max(0, baseList.length - 1), config.active_lyrics_theme ?? 0)
      );
      return baseList.map((item, i) =>
        i === idx ? normalizeThemePreset({ ...item, ...patch }) : item
      );
    }, true);
  }

  function updateConfig(patch: Partial<AppConfig>) {
    void onSaveConfig((prev) => ({ ...prev, ...patch }));
  }

  return (
    <div className="gc-panel p-2 mb-2">
      {/* Compact Lyrics Presenter Studio Toolbar */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <div className="d-flex align-items-center gap-1">
            <label htmlFor="lp-theme-select" className="small text-body-secondary mb-0">
              Presenter Theme:
            </label>
            <select
              id="lp-theme-select"
              aria-label="Lyrics Presenter Theme"
              className="form-select form-select-sm"
              style={{ width: "auto", maxWidth: 190 }}
              value={activeLyricsIdx}
              onChange={(e) => updateConfig({ active_lyrics_theme: Number(e.target.value) })}
            >
              {themes.map((t, i) => (
                <option key={i} value={i}>
                  {t.theme_name}
                </option>
              ))}
            </select>
          </div>

          <div className="d-flex align-items-center gap-1">
            <label htmlFor="lp-lines-select" className="small text-body-secondary mb-0">
              Split:
            </label>
            <select
              id="lp-lines-select"
              aria-label="Lyrics Lines Per Slide"
              className="form-select form-select-sm"
              style={{ width: "auto" }}
              value={effectiveLines}
              onChange={(e) => {
                const lines = Number(e.target.value);
                updateConfig({
                  lyrics_lines_per_slide: lines,
                  show_lyrics_two_lines: lines === 2,
                });
              }}
            >
              {SPLIT_LINE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div
            className="form-check form-switch mb-0 ms-1"
            title="Deactivated by default so Song Lyrics go to Stage Monitor & OBS without showing on Main Projector"
          >
            <input
              id="lp-chk-main-song"
              type="checkbox"
              className="form-check-input"
              checked={Boolean(config.screens?.main_song_enable)}
              onChange={(e) =>
                updateConfig({
                  screens: {
                    main_screen_enable: config.screens?.main_screen_enable ?? true,
                    main_verse_enable: config.screens?.main_verse_enable ?? true,
                    main_song_enable: e.target.checked,
                    main_monitor_index: config.screens?.main_monitor_index ?? null,
                    main_fullscreen: config.screens?.main_fullscreen ?? null,
                    stage_screen_enable: config.screens?.stage_screen_enable ?? false,
                    stage_output_enable: config.screens?.stage_output_enable ?? true,
                    stage_verse_enable: config.screens?.stage_verse_enable ?? true,
                    stage_song_enable: config.screens?.stage_song_enable ?? true,
                    stage_monitor_index: config.screens?.stage_monitor_index ?? null,
                    stage_fullscreen: config.screens?.stage_fullscreen ?? false,
                    aux_screen_enable: config.screens?.aux_screen_enable ?? true,
                    aux_monitor_index: config.screens?.aux_monitor_index ?? null,
                    aux_fullscreen: config.screens?.aux_fullscreen ?? false,
                    auto_open_on_present: config.screens?.auto_open_on_present ?? true,
                  },
                })
              }
            />
            <label htmlFor="lp-chk-main-song" className="form-check-label small mb-0">
              Main Screen ({config.screens?.main_song_enable ? "ON" : "OFF"})
            </label>
          </div>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-1">
          <button
            type="button"
            id="lp-toggle-customizer"
            className={`btn btn-sm ${expanded ? "btn-primary" : "btn-outline-info"}`}
            aria-expanded={expanded}
            onClick={onToggleExpanded}
          >
            <i className="bi-sliders me-1" />
            {expanded ? "Hide Presenter Customizer" : "Customize Lyrics Presenter"}
          </button>
          <button
            type="button"
            id="lp-open-theme-builder"
            className="btn btn-outline-secondary btn-sm"
            onClick={() => onOpenThemeBuilder(activeLyricsIdx)}
          >
            <i className="bi-palette me-1" />
            Theme Studio
          </button>
        </div>
      </div>

      {/* Expanded Live Lyrics Presenter Customizer */}
      {expanded && (
        <div className="mt-2 pt-2 border-top d-flex flex-column gap-2 small">
          {/* Layout & Visibility Controls */}
          <div className="row g-2 align-items-end">
            <div className="col-12 col-xl-6">
              <div className="text-body-secondary mb-1" style={{ fontSize: "0.72rem" }}>
                Quick Slide Layout
              </div>
              <div className="d-flex flex-wrap gap-1" role="group" aria-label="Lyrics layout presets">
                {PRESENTER_LAYOUT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="btn btn-outline-secondary btn-sm flex-grow-1 text-nowrap px-2"
                    onClick={() => patchLyricsTheme(preset.patch)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="col-4 col-xl-2">
              <label htmlFor="lp-h-align" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                H Align
              </label>
              <select
                id="lp-h-align"
                className="form-select form-select-sm"
                value={activeTheme.justification}
                onChange={(e) => patchLyricsTheme({ justification: e.target.value as Justification })}
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </div>
            <div className="col-4 col-xl-2">
              <label htmlFor="lp-v-align" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                V Align
              </label>
              <select
                id="lp-v-align"
                className="form-select form-select-sm"
                value={activeTheme.vertical_align ?? "center"}
                onChange={(e) => patchLyricsTheme({ vertical_align: e.target.value as VerticalAlign })}
              >
                <option value="top">Top</option>
                <option value="center">Middle</option>
                <option value="bottom">Bottom</option>
              </select>
            </div>
            <div className="col-4 col-xl-2">
              <label htmlFor="lp-title-mode" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                Title Header
              </label>
              <select
                id="lp-title-mode"
                className="form-select form-select-sm"
                value={config.lyrics_title_mode ?? "off"}
                onChange={(e) =>
                  updateConfig({ lyrics_title_mode: e.target.value as LyricsTitleMode })
                }
              >
                <option value="off">Off</option>
                <option value="first_slide">Slide 1</option>
                <option value="all_slides">All Slides</option>
              </select>
            </div>
          </div>

          {/* Typography & Font Scale */}
          <div className="row g-2 align-items-end">
            <div className="col-6 col-md-3">
              <label htmlFor="lp-primary-font" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                Primary Font
              </label>
              <select
                id="lp-primary-font"
                className="form-select form-select-sm"
                value={activeTheme.primary_font ?? ""}
                onChange={(e) => patchLyricsTheme({ primary_font: e.target.value })}
              >
                <option value="">Song Font</option>
                {fontChoices.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-md-3">
              <label htmlFor="lp-secondary-font" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                Secondary Font
              </label>
              <select
                id="lp-secondary-font"
                className="form-select form-select-sm"
                value={activeTheme.secondary_font ?? ""}
                onChange={(e) => patchLyricsTheme({ secondary_font: e.target.value })}
              >
                <option value="">Song Font</option>
                {fontChoices.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-md-2">
              <label htmlFor="lp-font-weight" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                Weight
              </label>
              <select
                id="lp-font-weight"
                className="form-select form-select-sm"
                value={activeTheme.font_weight ?? 700}
                onChange={(e) => patchLyricsTheme({ font_weight: Number(e.target.value) })}
              >
                <option value={400}>Regular</option>
                <option value={600}>SemiBold</option>
                <option value={700}>Bold</option>
                <option value={800}>ExtraBold</option>
              </select>
            </div>
            <div className="col-6 col-md-2">
              <label htmlFor="lp-max-font" className="form-label mb-0 gc-tabular" style={{ fontSize: "0.72rem" }}>
                Max Size: {activeTheme.max_font_size}px
              </label>
              <input
                id="lp-max-font"
                type="range"
                className="form-range"
                min={28}
                max={160}
                value={activeTheme.max_font_size}
                onChange={(e) => patchLyricsTheme({ max_font_size: Number(e.target.value) })}
              />
            </div>
            <div className="col-12 col-md-2">
              <label htmlFor="lp-line-height" className="form-label mb-0 gc-tabular" style={{ fontSize: "0.72rem" }}>
                Line Gap: {activeTheme.line_height || "1.26"}
              </label>
              <input
                id="lp-line-height"
                type="range"
                className="form-range"
                min={0.95}
                max={2.0}
                step={0.05}
                value={Number(activeTheme.line_height) || 1.26}
                onChange={(e) => patchLyricsTheme({ line_height: e.target.value })}
              />
            </div>
          </div>

          {/* Colors, Header Pill & Visual Effects */}
          <div className="row g-2 align-items-center">
            <div className="col-6 col-md-2">
              <label htmlFor="lp-color-1" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                Primary Color
              </label>
              <div className="d-flex gap-1">
                <input
                  id="lp-color-1"
                  type="color"
                  className="form-control form-control-color form-control-sm flex-grow-1"
                  value={activeTheme.text1_color_override || config.text1_color || "#ffffff"}
                  onChange={(e) => patchLyricsTheme({ text1_color_override: e.target.value })}
                />
                {activeTheme.text1_color_override && (
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm py-0 px-1"
                    title="Reset Primary Color"
                    onClick={() => patchLyricsTheme({ text1_color_override: "" })}
                  >
                    &times;
                  </button>
                )}
              </div>
            </div>
            <div className="col-6 col-md-2">
              <label htmlFor="lp-color-2" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                Secondary Color
              </label>
              <div className="d-flex gap-1">
                <input
                  id="lp-color-2"
                  type="color"
                  className="form-control form-control-color form-control-sm flex-grow-1"
                  value={activeTheme.text2_color_override || config.text2_color || "#ffffff"}
                  onChange={(e) => patchLyricsTheme({ text2_color_override: e.target.value })}
                />
                {activeTheme.text2_color_override && (
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm py-0 px-1"
                    title="Reset Secondary Color"
                    onClick={() => patchLyricsTheme({ text2_color_override: "" })}
                  >
                    &times;
                  </button>
                )}
              </div>
            </div>
            <div className="col-6 col-md-2">
              <label htmlFor="lp-scrim" className="form-label mb-0 gc-tabular" style={{ fontSize: "0.72rem" }}>
                Bg Dimmer: {Math.round((activeTheme.overlay_scrim_opacity ?? 0) * 100)}%
              </label>
              <input
                id="lp-scrim"
                type="range"
                className="form-range"
                min={0}
                max={0.85}
                step={0.05}
                value={activeTheme.overlay_scrim_opacity ?? 0}
                onChange={(e) => patchLyricsTheme({ overlay_scrim_opacity: Number(e.target.value) })}
              />
            </div>
            <div className="col-6 col-md-6 d-flex flex-wrap gap-3 pt-1">
              <div className="form-check mb-0">
                <input
                  id="lp-chk-secondary"
                  type="checkbox"
                  className="form-check-input"
                  checked={config.lyrics_show_secondary ?? true}
                  onChange={(e) => updateConfig({ lyrics_show_secondary: e.target.checked })}
                />
                <label htmlFor="lp-chk-secondary" className="form-check-label">
                  Secondary Lyrics
                </label>
              </div>
              <div className="form-check mb-0">
                <input
                  id="lp-chk-counter"
                  type="checkbox"
                  className="form-check-input"
                  checked={Boolean(config.lyrics_show_slide_counter)}
                  onChange={(e) => updateConfig({ lyrics_show_slide_counter: e.target.checked })}
                />
                <label htmlFor="lp-chk-counter" className="form-check-label">
                  Slide Counter
                </label>
              </div>
              <div className="form-check mb-0">
                <input
                  id="lp-chk-hide-stanza"
                  type="checkbox"
                  className="form-check-input"
                  checked={config.hide_stanza_number}
                  onChange={(e) => updateConfig({ hide_stanza_number: e.target.checked })}
                />
                <label htmlFor="lp-chk-hide-stanza" className="form-check-label">
                  Hide Stanza #
                </label>
              </div>
              <div className="form-check mb-0">
                <input
                  id="lp-chk-swap"
                  type="checkbox"
                  className="form-check-input"
                  checked={activeTheme.swap_translations}
                  onChange={(e) => patchLyricsTheme({ swap_translations: e.target.checked })}
                />
                <label htmlFor="lp-chk-swap" className="form-check-label">
                  Swap Languages
                </label>
              </div>
              <div className="form-check mb-0">
                <input
                  id="lp-chk-uppercase"
                  type="checkbox"
                  className="form-check-input"
                  checked={activeTheme.enable_uppercase}
                  onChange={(e) => patchLyricsTheme({ enable_uppercase: e.target.checked })}
                />
                <label htmlFor="lp-chk-uppercase" className="form-check-label">
                  UPPERCASE
                </label>
              </div>
              <div className="form-check mb-0">
                <input
                  id="lp-chk-box"
                  type="checkbox"
                  className="form-check-input"
                  checked={activeTheme.enable_black_box}
                  onChange={(e) => patchLyricsTheme({ enable_black_box: e.target.checked })}
                />
                <label htmlFor="lp-chk-box" className="form-check-label">
                  Dark Box
                </label>
              </div>
              <div className="form-check mb-0">
                <input
                  id="lp-chk-outline"
                  type="checkbox"
                  className="form-check-input"
                  checked={activeTheme.enable_outline}
                  onChange={(e) => patchLyricsTheme({ enable_outline: e.target.checked })}
                />
                <label htmlFor="lp-chk-outline" className="form-check-label">
                  Outline
                </label>
              </div>
              <div className="form-check mb-0">
                <input
                  id="lp-chk-shadow"
                  type="checkbox"
                  className="form-check-input"
                  checked={activeTheme.enable_shadow}
                  onChange={(e) => patchLyricsTheme({ enable_shadow: e.target.checked })}
                />
                <label htmlFor="lp-chk-shadow" className="form-check-label">
                  Shadow
                </label>
              </div>
              <div className="form-check mb-0">
                <input
                  id="lp-chk-song-font"
                  type="checkbox"
                  className="form-check-input"
                  checked={config.lyrics_use_song_font ?? true}
                  onChange={(e) => updateConfig({ lyrics_use_song_font: e.target.checked })}
                />
                <label htmlFor="lp-chk-song-font" className="form-check-label">
                  Use Song Font
                </label>
              </div>
              <div className="form-check mb-0">
                <input
                  id="lp-chk-title-intro"
                  type="checkbox"
                  className="form-check-input"
                  checked={Boolean(config.lyrics_show_title_intro)}
                  onChange={(e) => updateConfig({ lyrics_show_title_intro: e.target.checked })}
                />
                <label htmlFor="lp-chk-title-intro" className="form-check-label">
                  Title Intro Slide
                </label>
              </div>
              <div className="form-check mb-0">
                <input
                  id="lp-chk-copyright"
                  type="checkbox"
                  className="form-check-input"
                  checked={config.lyrics_show_copyright_footer ?? true}
                  onChange={(e) =>
                    updateConfig({ lyrics_show_copyright_footer: e.target.checked })
                  }
                />
                <label htmlFor="lp-chk-copyright" className="form-check-label">
                  Copyright Footer
                </label>
              </div>
            </div>
          </div>

          {/* Dedicated Song Presentation Background & Colors (Separate from Bible Verses) */}
          <div id="lp-song-visuals-box" className="border-top pt-2 mt-1">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
              <div className="form-check mb-0">
                <input
                  id="lp-chk-song-separate"
                  type="checkbox"
                  className="form-check-input"
                  checked={Boolean(config.song_visuals_separate)}
                  onChange={(e) =>
                    updateConfig({ song_visuals_separate: e.target.checked })
                  }
                />
                <label htmlFor="lp-chk-song-separate" className="form-check-label fw-semibold">
                  Separate Song Background &amp; Visuals (Independent from Bible)
                </label>
              </div>
              <button
                id="lp-sync-song-from-bible"
                type="button"
                className="btn btn-outline-secondary btn-sm py-0 px-2"
                onClick={() =>
                  updateConfig({
                    song_visuals_separate: true,
                    song_background_asset: config.background_asset,
                    song_is_video_background: config.is_video_background,
                    song_shaded_background: config.shaded_background,
                    song_layer_color: config.layer_color,
                    song_text1_color: config.text1_color,
                    song_text2_color: config.text2_color,
                  })
                }
              >
                Copy from Bible Setup
              </button>
            </div>

            <div className="row g-2 align-items-end">
              <div className="col-12 col-md-5">
                <label htmlFor="lp-song-bg-select" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                  Song Projector Background
                </label>
                <select
                  id="lp-song-bg-select"
                  className="form-select form-select-sm"
                  value={config.song_background_asset ?? ""}
                  onChange={(e) => {
                    const bg = e.target.value;
                    updateConfig({
                      song_visuals_separate: true,
                      song_background_asset: bg ? bg : null,
                      song_is_video_background: bg ? isVideoAsset(bg) : false,
                    });
                  }}
                >
                  <option value="">None (Solid / Theme Gradient Only)</option>
                  {backgrounds.map((bg) => (
                    <option key={bg} value={bg}>
                      {isVideoAsset(bg) ? `[Video] ${bg}` : bg}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-4 col-md-2">
                <label htmlFor="lp-song-text1-color" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                  Song Text 1
                </label>
                <input
                  id="lp-song-text1-color"
                  type="color"
                  className="form-control form-control-color form-control-sm w-100"
                  value={config.song_text1_color || config.text1_color || "#ffffff"}
                  onChange={(e) =>
                    updateConfig({
                      song_visuals_separate: true,
                      song_text1_color: e.target.value,
                    })
                  }
                />
              </div>
              <div className="col-4 col-md-2">
                <label htmlFor="lp-song-text2-color" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                  Song Text 2
                </label>
                <input
                  id="lp-song-text2-color"
                  type="color"
                  className="form-control form-control-color form-control-sm w-100"
                  value={config.song_text2_color || config.text2_color || "#ffffff"}
                  onChange={(e) =>
                    updateConfig({
                      song_visuals_separate: true,
                      song_text2_color: e.target.value,
                    })
                  }
                />
              </div>
              <div className="col-4 col-md-1">
                <label htmlFor="lp-song-layer-color" className="form-label mb-1" style={{ fontSize: "0.72rem" }}>
                  Tint
                </label>
                <input
                  id="lp-song-layer-color"
                  type="color"
                  className="form-control form-control-color form-control-sm w-100"
                  value={config.song_layer_color || config.layer_color || "#000000"}
                  onChange={(e) =>
                    updateConfig({
                      song_visuals_separate: true,
                      song_layer_color: e.target.value,
                    })
                  }
                />
              </div>
              <div className="col-12 col-md-2 d-flex align-items-center pb-1">
                <div className="form-check mb-0">
                  <input
                    id="lp-song-shaded"
                    type="checkbox"
                    className="form-check-input"
                    checked={Boolean(config.song_shaded_background)}
                    onChange={(e) =>
                      updateConfig({
                        song_visuals_separate: true,
                        song_shaded_background: e.target.checked,
                      })
                    }
                  />
                  <label htmlFor="lp-song-shaded" className="form-check-label">
                    Shaded BG
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
