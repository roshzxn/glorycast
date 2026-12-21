import type {
  AppConfig,
  Justification,
  LiveSnapshot,
  StageMonitorSettings,
  ThemePreset,
} from "../types";
import {
  DEFAULT_STAGE_MONITOR_SETTINGS,
  StageMonitorRenderer,
  normalizeStageMonitorSettings,
} from "./StageMonitorRenderer";

export function StageMonitorCustomizer({
  config,
  snapshot,
  themes,
  fontsList,
  onUpdateStageMonitor,
}: {
  config: AppConfig;
  snapshot: LiveSnapshot | null;
  themes: ThemePreset[];
  fontsList: string[];
  onUpdateStageMonitor: (patch: Partial<StageMonitorSettings>) => void;
}) {
  const sm = normalizeStageMonitorSettings(
    config.stage_monitor,
    snapshot?.stage.show_time,
    snapshot?.stage.green_screen
  );

  const previewSnap: LiveSnapshot = snapshot?.presentation.is_live
    ? {
        ...snapshot,
        stage: {
          ...snapshot.stage,
          settings: sm,
        },
      }
    : {
        presentation: {
          is_live: true,
          theme_only: false,
          mode: {
            type: "verse",
            book: 43,
            chapter: 3,
            verse: 16,
            ref_text: "John 3:16",
            primary: "For God so loved the world, that he gave his only begotten Son.",
            secondary: "தேவன் தம்முடைய ஒரேபேறான குமாரனைத் தந்தருளினார்.",
            primary_next: "That whosoever believeth in him should not perish, but have everlasting life.",
            primary_font: "Baloo Thambi",
            secondary_font: "Baloo Thambi",
            copyright: "",
            primary_rtl: false,
            secondary_rtl: false,
          },
          theme: themes[0] ?? ({} as ThemePreset),
          background_url: null,
          is_video_background: false,
          shaded_background: false,
          layer_color: "#000000",
          text1_color: "#ffffff",
          text2_color: "#ffffff",
          enable_transition: false,
          show_date: false,
          show_vv_logo: false,
          show_custom_logo: false,
          logo_line1: "",
          logo_line2: "",
          revision: 1,
        },
        aux: snapshot?.aux ?? {
          is_live: false,
          asset_url: null,
          kind: null,
          fit_contain: true,
          paused: false,
          muted: true,
          caption: null,
          revision: 0,
        },
        stage: {
          alert_message: snapshot?.stage.alert_message ?? "",
          show_time: sm.show_time,
          green_screen: sm.green_screen,
          live_chord_title: null,
          live_chord_key: null,
          live_chord_text: null,
          transpose_steps: 0,
          settings: sm,
        },
        obs: config.obs,
        voice: snapshot?.voice ?? {
          listening: false,
          device_name: null,
          provider: "transcript_only",
          level_rms: 0,
          last_transcript: "",
          candidates: [],
        },
      };

  return (
    <div id="op-stage-customizer" className="border-top pt-2 mt-2 small">
      <div className="d-flex justify-content-between align-items-center mb-2">
        <span className="fw-semibold">Monitor View Canvas Customizer (Auto-Fit Full Size)</span>
        <button
          id="op-stage-reset"
          type="button"
          className="btn btn-outline-secondary btn-sm py-0 px-2"
          onClick={() => onUpdateStageMonitor(DEFAULT_STAGE_MONITOR_SETTINGS)}
        >
          Clean Fullscreen Default
        </button>
      </div>

      <div className="row g-2 align-items-start">
        <div className="col-md-5">
          <div
            className="border rounded overflow-hidden bg-black w-100"
            style={{ aspectRatio: "16 / 9" }}
          >
            <StageMonitorRenderer
              snapshot={previewSnap}
              previewScale={0.2}
            />
          </div>
        </div>

        <div className="col-md-7 d-flex flex-column gap-2">
          <div className="d-flex flex-wrap gap-3">
            <div className="form-check mb-0">
              <input
                id="op-stage-show-time"
                type="checkbox"
                className="form-check-input"
                checked={sm.show_time}
                onChange={(e) => onUpdateStageMonitor({ show_time: e.target.checked })}
              />
              <label htmlFor="op-stage-show-time" className="form-check-label">
                Show Time
              </label>
            </div>
            <div className="form-check mb-0">
              <input
                id="op-stage-show-header"
                type="checkbox"
                className="form-check-input"
                checked={sm.show_header}
                onChange={(e) => onUpdateStageMonitor({ show_header: e.target.checked })}
              />
              <label htmlFor="op-stage-show-header" className="form-check-label">
                Show Ref / Title
              </label>
            </div>
            <div className="form-check mb-0">
              <input
                id="op-stage-show-upnext"
                type="checkbox"
                className="form-check-input"
                checked={sm.show_up_next}
                onChange={(e) => onUpdateStageMonitor({ show_up_next: e.target.checked })}
              />
              <label htmlFor="op-stage-show-upnext" className="form-check-label">
                Show Up Next
              </label>
            </div>
            <div className="form-check mb-0">
              <input
                id="op-stage-show-secondary"
                type="checkbox"
                className="form-check-input"
                checked={sm.show_secondary}
                onChange={(e) => onUpdateStageMonitor({ show_secondary: e.target.checked })}
              />
              <label htmlFor="op-stage-show-secondary" className="form-check-label">
                Secondary Text
              </label>
            </div>
            <div className="form-check mb-0">
              <input
                id="op-stage-show-chords"
                type="checkbox"
                className="form-check-input"
                checked={sm.show_chords}
                onChange={(e) => onUpdateStageMonitor({ show_chords: e.target.checked })}
              />
              <label htmlFor="op-stage-show-chords" className="form-check-label">
                Chords Panel
              </label>
            </div>
            <div className="form-check mb-0">
              <input
                id="op-stage-mirror-program"
                type="checkbox"
                className="form-check-input"
                checked={sm.mirror_program}
                onChange={(e) => onUpdateStageMonitor({ mirror_program: e.target.checked })}
              />
              <label htmlFor="op-stage-mirror-program" className="form-check-label">
                Mirror Program
              </label>
            </div>
            <div className="form-check mb-0">
              <input
                id="op-stage-chroma"
                type="checkbox"
                className="form-check-input"
                checked={sm.green_screen}
                onChange={(e) => onUpdateStageMonitor({ green_screen: e.target.checked })}
              />
              <label htmlFor="op-stage-chroma" className="form-check-label">
                Chroma Green
              </label>
            </div>
          </div>

          <div className="row g-2 align-items-end">
            <div className="col-6">
              <label htmlFor="op-stage-max-font" className="form-label mb-0 gc-tabular">
                Max Auto-Fit Font: {sm.max_font_size}px
              </label>
              <input
                id="op-stage-max-font"
                type="range"
                className="form-range"
                min={48}
                max={240}
                step={4}
                value={sm.max_font_size}
                onChange={(e) => onUpdateStageMonitor({ max_font_size: Number(e.target.value) })}
              />
            </div>
            <div className="col-6">
              <label htmlFor="op-stage-padding" className="form-label mb-0 gc-tabular">
                Canvas Margin: {sm.padding_px}px
              </label>
              <input
                id="op-stage-padding"
                type="range"
                className="form-range"
                min={8}
                max={120}
                step={4}
                value={sm.padding_px}
                onChange={(e) => onUpdateStageMonitor({ padding_px: Number(e.target.value) })}
              />
            </div>
            <div className="col-6">
              <label htmlFor="op-stage-upnext-font" className="form-label mb-0 gc-tabular">
                Up Next Font: {sm.up_next_font_size ?? 36}px
              </label>
              <input
                id="op-stage-upnext-font"
                type="range"
                className="form-range"
                min={16}
                max={96}
                step={2}
                value={sm.up_next_font_size ?? 36}
                onChange={(e) =>
                  onUpdateStageMonitor({ up_next_font_size: Number(e.target.value) })
                }
              />
            </div>
            <div className="col-6">
              <label htmlFor="op-stage-chord-font" className="form-label mb-0 gc-tabular">
                Chords Font: {sm.chord_font_size ?? 22}px
              </label>
              <input
                id="op-stage-chord-font"
                type="range"
                className="form-range"
                min={12}
                max={48}
                step={2}
                value={sm.chord_font_size ?? 22}
                onChange={(e) =>
                  onUpdateStageMonitor({ chord_font_size: Number(e.target.value) })
                }
              />
            </div>
          </div>

          <div className="row g-2 align-items-end">
            <div className="col-3">
              <label htmlFor="op-stage-text-align" className="form-label mb-1">
                Align
              </label>
              <select
                id="op-stage-text-align"
                className="form-select form-select-sm"
                value={sm.text_align}
                onChange={(e) =>
                  onUpdateStageMonitor({ text_align: e.target.value as Justification })
                }
              >
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </div>
            <div className="col-4">
              <label htmlFor="op-stage-font" className="form-label mb-1">
                Font
              </label>
              <select
                id="op-stage-font"
                className="form-select form-select-sm"
                value={sm.primary_font}
                onChange={(e) => onUpdateStageMonitor({ primary_font: e.target.value })}
              >
                <option value="">Slide Default</option>
                {fontsList.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-5 d-flex gap-1">
              <div className="flex-grow-1">
                <label htmlFor="op-stage-bg-color" className="form-label mb-1">
                  BG
                </label>
                <input
                  id="op-stage-bg-color"
                  type="color"
                  className="form-control form-control-color form-control-sm w-100"
                  value={sm.bg_color}
                  onChange={(e) => onUpdateStageMonitor({ bg_color: e.target.value })}
                />
              </div>
              <div className="flex-grow-1">
                <label htmlFor="op-stage-primary-color" className="form-label mb-1">
                  P1
                </label>
                <input
                  id="op-stage-primary-color"
                  type="color"
                  className="form-control form-control-color form-control-sm w-100"
                  value={sm.primary_color}
                  onChange={(e) => onUpdateStageMonitor({ primary_color: e.target.value })}
                />
              </div>
              <div className="flex-grow-1">
                <label htmlFor="op-stage-secondary-color" className="form-label mb-1">
                  P2
                </label>
                <input
                  id="op-stage-secondary-color"
                  type="color"
                  className="form-control form-control-color form-control-sm w-100"
                  value={sm.secondary_color}
                  onChange={(e) => onUpdateStageMonitor({ secondary_color: e.target.value })}
                />
              </div>
              <div className="flex-grow-1">
                <label htmlFor="op-stage-upnext-color" className="form-label mb-1">
                  Next
                </label>
                <input
                  id="op-stage-upnext-color"
                  type="color"
                  className="form-control form-control-color form-control-sm w-100"
                  value={sm.up_next_color ?? "#CBD5E1"}
                  onChange={(e) => onUpdateStageMonitor({ up_next_color: e.target.value })}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
