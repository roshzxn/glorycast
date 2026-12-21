import React, { useRef, useState } from "react";
import { SlideCanvas } from "./SlideCanvas";
import { resolveBackendUrl } from "../lib/backend";
import {
  DEFAULT_THEME_PRESET,
  STUDIO_THEME_TEMPLATES,
  normalizeThemePreset,
} from "../lib/themeDefaults";
import type { Justification, PresentationState, ThemePreset, VerticalAlign } from "../types";

const STAGE_W = 592;
const STAGE_H = 333;
const SCALE = STAGE_W / 1920;

const GRADIENT_SWATCHES = [
  { label: "None (Global BG)", value: "" },
  {
    label: "Deep Sapphire",
    value: "linear-gradient(135deg, #090d16 0%, #172554 50%, #1e1b4b 100%)",
  },
  {
    label: "Crimson Velvet",
    value: "linear-gradient(135deg, #18090c 0%, #450a0a 50%, #7f1d1d 100%)",
  },
  {
    label: "Sanctuary Emerald",
    value: "linear-gradient(135deg, #041513 0%, #064e3b 55%, #0f172a 100%)",
  },
  {
    label: "Royal Plum Gold",
    value: "linear-gradient(135deg, #140826 0%, #3b0764 55%, #4c1d95 100%)",
  },
  {
    label: "Obsidian Radial",
    value: "radial-gradient(circle at 50% 30%, #1e293b 0%, #090d16 65%, #000000 100%)",
  },
];

type BoxId = 0 | 1 | 2;
type BuilderTab = "presets" | "layout" | "typography" | "colors" | "backdrop" | "io";
type PreviewSampleKind = "dual_verse" | "song" | "english";

type DragTarget = {
  box: BoxId;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  origLeft: number;
  origTop: number;
  origRight: number;
  origBottom: number;
};

export function ThemeBuilderModal({
  themes,
  fonts = ["Baloo Thambi", "Baloo Thambi 2", "Noto Sans Tamil", "Mukta Malar", "Cabin", "Montserrat"],
  backgrounds = [],
  backgroundUrl = "/media/backgrounds/e.jpg",
  initialThemeIndex = 0,
  initialSampleKind = "dual_verse",
  sampleSong = null,
  onSaveThemes,
  onClose,
}: {
  themes: ThemePreset[];
  fonts?: string[];
  backgrounds?: string[];
  backgroundUrl?: string | null;
  initialThemeIndex?: number;
  initialSampleKind?: PreviewSampleKind;
  sampleSong?: {
    title: string;
    primary: string;
    secondary?: string | null;
    primary_font?: string;
    secondary_font?: string | null;
  } | null;
  onSaveThemes: (updated: ThemePreset[]) => Promise<void>;
  onClose: () => void;
}) {
  const [drafts, setDrafts] = useState<ThemePreset[]>(() =>
    themes.map((t) => normalizeThemePreset(t))
  );
  const [selectedIdx, setSelectedIdx] = useState(() =>
    Math.max(0, Math.min(Math.max(0, themes.length - 1), initialThemeIndex))
  );
  const [tab, setTab] = useState<BuilderTab>("presets");
  const [showGuides, setShowGuides] = useState(true);
  const [sampleKind, setSampleKind] = useState<PreviewSampleKind>(initialSampleKind);
  const [jsonText, setJsonText] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dragRef = useRef<DragTarget | null>(null);

  const active = normalizeThemePreset(drafts[selectedIdx] ?? drafts[0] ?? DEFAULT_THEME_PRESET);

  function patchActive(patch: Partial<ThemePreset>) {
    setDrafts((prev) =>
      prev.map((item, idx) => (idx === selectedIdx ? normalizeThemePreset({ ...item, ...patch }) : item))
    );
  }

  function startDrag(e: React.MouseEvent, box: BoxId, mode: "move" | "resize") {
    e.stopPropagation();
    e.preventDefault();
    const coords =
      box === 0
        ? [active.header_left ?? 520, active.header_top ?? 26, active.header_right ?? 1400, active.header_bottom ?? 94]
        : box === 1
          ? [active.content1_left, active.content1_top, active.content1_right, active.content1_bottom]
          : [active.content2_left, active.content2_top, active.content2_right, active.content2_bottom];
    dragRef.current = {
      box,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: coords[0],
      origTop: coords[1],
      origRight: coords[2],
      origBottom: coords[3],
    };
  }

  function handleMouseMove(e: React.MouseEvent) {
    const d = dragRef.current;
    if (!d) return;
    const snap = (v: number) => Math.round(v / 5) * 5;
    const dx = snap((e.clientX - d.startX) / SCALE);
    const dy = snap((e.clientY - d.startY) / SCALE);
    let left = d.origLeft;
    let top = d.origTop;
    let right = d.origRight;
    let bottom = d.origBottom;
    if (d.mode === "move") {
      const w = d.origRight - d.origLeft;
      const h = d.origBottom - d.origTop;
      left = Math.max(0, Math.min(1920 - w, d.origLeft + dx));
      top = Math.max(0, Math.min(1080 - h, d.origTop + dy));
      right = left + w;
      bottom = top + h;
    } else {
      right = Math.max(d.origLeft + 140, Math.min(1920, d.origRight + dx));
      bottom = Math.max(d.origTop + (d.box === 0 ? 44 : 80), Math.min(1080, d.origBottom + dy));
    }
    if (d.box === 0) {
      patchActive({ header_left: left, header_top: top, header_right: right, header_bottom: bottom });
    } else if (d.box === 1) {
      patchActive({ content1_left: left, content1_top: top, content1_right: right, content1_bottom: bottom });
    } else {
      patchActive({ content2_left: left, content2_top: top, content2_right: right, content2_bottom: bottom });
    }
  }

  const previewPresentation: PresentationState = {
    is_live: true,
    theme_only: false,
    theme: active,
    background_url: resolveBackendUrl(backgroundUrl || "/media/backgrounds/e.jpg"),
    is_video_background: /\.(mp4|webm|mov)$/i.test(backgroundUrl || ""),
    shaded_background: false,
    layer_color: "#000000",
    text1_color: "#ffffff",
    text2_color: "#ffffff",
    enable_transition: false,
    show_date: false,
    show_vv_logo: false,
    show_custom_logo: false,
    logo_line1: "GloryCast",
    logo_line2: "",
    revision: 1,
    mode:
      sampleKind === "song"
        ? {
            type: "lyrics",
            song_id: 1,
            title: sampleSong?.title || "Amazing Grace",
            slide_idx: 0,
            total_slides: 4,
            primary:
              sampleSong?.primary ||
              "துதிகளின் மத்தியில் வாசம் செய்யும்\nதேவா உம்மை ஆராதிக்கிறோம்",
            secondary:
              sampleSong !== null
                ? (sampleSong.secondary ?? null)
                : "You who dwell amidst the praises\nLord we worship and adore You",
            primary_font: sampleSong?.primary_font || "Baloo Thambi",
            secondary_font: sampleSong?.secondary_font ?? "Baloo Thambi",
            copyright: "Public Domain",
            show_title_header: true,
            show_slide_counter: true,
          }
        : sampleKind === "english"
          ? {
              type: "verse",
              book: 19,
              chapter: 23,
              verse: 1,
              ref_text: "Psalm 23:1",
              primary: "The LORD is my shepherd; I shall not want.",
              secondary: null,
              primary_font: "Baloo Thambi",
              secondary_font: null,
              copyright: "KJV Public Domain",
              primary_rtl: false,
              secondary_rtl: false,
            }
          : {
              type: "verse",
              book: 43,
              chapter: 3,
              verse: 16,
              ref_text: "யோவான் 3:16",
              primary:
                "தேவன், தம்முடைய ஒரேபேறான குமாரனை விசுவாசிக்கிறவன் எவனோ அவன் கெட்டுப்போகாமல் நித்தியஜீவனை அடையும்படிக்கு, அவரைத் தந்தருளி, இவ்வளவாய் உலகத்தில் அன்பு கூர்ந்தார்.",
              secondary:
                "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.",
              primary_font: "Baloo Thambi",
              secondary_font: "Baloo Thambi",
              copyright: "Bible Society of India (BSI)",
              primary_rtl: false,
              secondary_rtl: false,
            },
  };

  async function saveAll() {
    setSaving(true);
    try {
      await onSaveThemes(drafts);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function applyQuickAlign(preset: "full_dual" | "lower_third" | "top_banner" | "vertical_cols") {
    if (preset === "full_dual") {
      patchActive({
        header_left: 520, header_top: 26, header_right: 1400, header_bottom: 94, header_auto_width: true,
        content1_left: 80, content1_top: 130, content1_right: 1835, content1_bottom: 550,
        content2_left: 80, content2_top: 550, content2_right: 1835, content2_bottom: 970,
        proportional_split: true,
      });
    } else if (preset === "lower_third") {
      patchActive({
        header_left: 90, header_top: 638, header_right: 760, header_bottom: 706, header_auto_width: true,
        content1_left: 90, content1_top: 720, content1_right: 1830, content1_bottom: 880,
        content2_left: 90, content2_top: 885, content2_right: 1830, content2_bottom: 1020,
        proportional_split: true,
      });
    } else if (preset === "top_banner") {
      patchActive({
        header_left: 520, header_top: 20, header_right: 1400, header_bottom: 84, header_auto_width: true,
        content1_left: 110, content1_top: 96, content1_right: 1810, content1_bottom: 245,
        content2_left: 110, content2_top: 250, content2_right: 1810, content2_bottom: 390,
        proportional_split: false,
      });
    } else {
      patchActive({
        header_left: 520, header_top: 30, header_right: 1400, header_bottom: 98, header_auto_width: true,
        content1_left: 110, content1_top: 150, content1_right: 920, content1_bottom: 930,
        content2_left: 1000, content2_top: 150, content2_right: 1810, content2_bottom: 930,
        proportional_split: false,
      });
    }
  }

  function renderDragBox(box: BoxId, label: string, color: string, l: number, t: number, r: number, b: number) {
    return (
      <div
        onMouseDown={(e) => startDrag(e, box, "move")}
        style={{
          position: "absolute",
          left: l * SCALE,
          top: t * SCALE,
          width: Math.max(24, (r - l) * SCALE),
          height: Math.max(18, (b - t) * SCALE),
          border: `1.5px dashed ${color}`,
          backgroundColor: `${color}1f`,
          cursor: "move",
          fontSize: "10px",
          fontWeight: 700,
          color: "#fff",
          textShadow: "0 1px 3px #000",
          zIndex: 5,
        }}
        className="d-flex align-items-start justify-content-start p-1"
      >
        <span style={{ background: "rgba(0,0,0,0.6)", padding: "0 4px", borderRadius: 3 }}>
          {label}
        </span>
        <div
          onMouseDown={(e) => startDrag(e, box, "resize")}
          style={{
            position: "absolute",
            right: -1,
            bottom: -1,
            width: 11,
            height: 11,
            backgroundColor: color,
            cursor: "nwse-resize",
            borderRadius: 2,
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="modal d-block show"
      tabIndex={-1}
      style={{ backgroundColor: "rgba(0,0,0,0.72)" }}
      onMouseMove={handleMouseMove}
      onMouseUp={() => {
        dragRef.current = null;
      }}
    >
      <div className="modal-dialog modal-xl modal-dialog-scrollable" style={{ maxWidth: "1180px" }}>
        <div className="modal-content">
          <div className="modal-header py-2">
            <h5 className="modal-title fs-6 fw-bold">
              <i className="bi-palette me-2 text-primary" />
              GloryCast Theme Builder Studio
            </h5>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
          </div>

          <div className="modal-body p-3">
            <div className="row g-3">
              {/* LEFT: LIVE SLIDE PREVIEW + DRAG HANDLES */}
              <div className="col-lg-7">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                  <div className="d-flex align-items-center gap-2">
                    <select
                      id="tb-preset-select"
                      aria-label="Select Theme Preset"
                      className="form-select form-select-sm"
                      style={{ width: 220 }}
                      value={selectedIdx}
                      onChange={(e) => setSelectedIdx(Number(e.target.value))}
                    >
                      {drafts.map((t, i) => (
                        <option key={i} value={i}>
                          {i + 1}. {t.theme_name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-outline-primary btn-sm"
                      onClick={() => {
                        setDrafts((p) => [
                          ...p,
                          { ...DEFAULT_THEME_PRESET, theme_name: `Theme ${drafts.length + 1}` },
                        ]);
                        setSelectedIdx(drafts.length);
                      }}
                    >
                      New
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      onClick={() => {
                        setDrafts((p) => [...p, { ...active, theme_name: `${active.theme_name} (Copy)` }]);
                        setSelectedIdx(drafts.length);
                      }}
                    >
                      Copy
                    </button>
                  </div>

                  <div className="d-flex align-items-center gap-2">
                    <select
                      id="tb-sample-kind"
                      aria-label="Preview Sample Type"
                      className="form-select form-select-sm"
                      value={sampleKind}
                      onChange={(e) => setSampleKind(e.target.value as PreviewSampleKind)}
                    >
                      <option value="dual_verse">Sample: Dual Verse</option>
                      <option value="song">Sample: Worship Song</option>
                      <option value="english">Sample: Single English</option>
                    </select>
                    <button
                      type="button"
                      className={`btn btn-sm ${showGuides ? "btn-warning" : "btn-outline-secondary"}`}
                      onClick={() => setShowGuides((v) => !v)}
                    >
                      {showGuides ? "Hide Guides" : "Drag Boxes"}
                    </button>
                  </div>
                </div>

                <div
                  style={{ width: STAGE_W, height: STAGE_H, position: "relative", maxWidth: "100%" }}
                  className="border rounded overflow-hidden shadow mx-auto"
                >
                  <SlideCanvas presentation={previewPresentation} width={STAGE_W} height={STAGE_H} />
                  {showGuides && (
                    <>
                      {renderDragBox(
                        0,
                        "Header",
                        "#38bdf8",
                        active.header_left ?? 520,
                        active.header_top ?? 26,
                        active.header_right ?? 1400,
                        active.header_bottom ?? 94
                      )}
                      {renderDragBox(
                        1,
                        "Text 1",
                        "#ffffff",
                        active.content1_left,
                        active.content1_top,
                        active.content1_right,
                        active.content1_bottom
                      )}
                      {!active.show_primary_lang &&
                        renderDragBox(
                          2,
                          "Text 2",
                          "#fbbf24",
                          active.content2_left,
                          active.content2_top,
                          active.content2_right,
                          active.content2_bottom
                        )}
                    </>
                  )}
                </div>

                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-2 small">
                  <div className="btn-group btn-group-sm">
                    <button type="button" className="btn btn-outline-secondary" onClick={() => applyQuickAlign("full_dual")}>
                      Full Dual
                    </button>
                    <button type="button" className="btn btn-outline-secondary" onClick={() => applyQuickAlign("lower_third")}>
                      Lower Third
                    </button>
                    <button type="button" className="btn btn-outline-secondary" onClick={() => applyQuickAlign("top_banner")}>
                      Top Banner
                    </button>
                    <button type="button" className="btn btn-outline-secondary" onClick={() => applyQuickAlign("vertical_cols")}>
                      2-Column
                    </button>
                  </div>
                  <span className="text-body-secondary">
                    1920x1080 Canvas · {active.primary_font || "Baloo Thambi"}
                  </span>
                </div>

                <div className="row g-2 mt-2">
                  <div className="col-md-5">
                    <label htmlFor="tb-preset-name" className="form-label small mb-1">Preset Name</label>
                    <input
                      id="tb-preset-name"
                      type="text"
                      className="form-control form-control-sm"
                      value={active.theme_name}
                      onChange={(e) => patchActive({ theme_name: e.target.value })}
                    />
                  </div>
                  <div className="col-md-7">
                    <label htmlFor="tb-preset-desc" className="form-label small mb-1">Description</label>
                    <input
                      id="tb-preset-desc"
                      type="text"
                      className="form-control form-control-sm"
                      value={active.theme_description}
                      onChange={(e) => patchActive({ theme_description: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              {/* RIGHT: STUDIO CUSTOMIZER TABS */}
              <div className="col-lg-5 d-flex flex-column">
                <ul className="nav gc-nav-pills nav-fill small">
                  {(
                    [
                      ["presets", "Templates"],
                      ["layout", "Layout"],
                      ["typography", "Fonts"],
                      ["colors", "Colors"],
                      ["backdrop", "Backdrop"],
                      ["io", "JSON"],
                    ] as const
                  ).map(([id, lbl]) => (
                    <li className="nav-item" key={id}>
                      <button
                        type="button"
                        className={`nav-link py-1 px-2 ${tab === id ? "active" : ""}`}
                        onClick={() => setTab(id)}
                      >
                        {lbl}
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="gc-tab-pane p-2 flex-grow-1 overflow-auto small" style={{ maxHeight: 410 }}>
                  {tab === "presets" && (
                    <div className="d-flex flex-column gap-2">
                      <div className="fw-semibold">One-Click Modern Templates (Apply to Selected)</div>
                      {STUDIO_THEME_TEMPLATES.map((tpl, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="btn btn-outline-secondary btn-sm text-start d-flex justify-content-between align-items-center"
                          onClick={() =>
                            patchActive({
                              ...tpl,
                              theme_name: active.theme_name,
                            })
                          }
                        >
                          <div>
                            <div className="fw-semibold">{tpl.theme_name}</div>
                            <div className="text-body-secondary" style={{ fontSize: "0.72rem" }}>
                              {tpl.theme_description}
                            </div>
                          </div>
                          <span className="badge text-bg-primary">Apply</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        className="btn btn-outline-warning btn-sm mt-2"
                        onClick={() => patchActive({ ...DEFAULT_THEME_PRESET, theme_name: active.theme_name })}
                      >
                        Reset Selected Preset to Default
                      </button>
                    </div>
                  )}

                  {tab === "layout" && (
                    <div className="d-flex flex-column gap-2">
                      <div className="row g-2">
                        <div className="col-6">
                          <label htmlFor="tb-h-align" className="form-label mb-1">Horizontal Align</label>
                          <select
                            id="tb-h-align"
                            className="form-select form-select-sm"
                            value={active.justification}
                            onChange={(e) => patchActive({ justification: e.target.value as Justification })}
                          >
                            <option value="left">Left</option>
                            <option value="center">Center</option>
                            <option value="right">Right</option>
                          </select>
                        </div>
                        <div className="col-6">
                          <label htmlFor="tb-v-align" className="form-label mb-1">Vertical Align</label>
                          <select
                            id="tb-v-align"
                            className="form-select form-select-sm"
                            value={active.vertical_align ?? "center"}
                            onChange={(e) => patchActive({ vertical_align: e.target.value as VerticalAlign })}
                          >
                            <option value="top">Top</option>
                            <option value="center">Middle</option>
                            <option value="bottom">Bottom</option>
                          </select>
                        </div>
                      </div>

                      {(
                        [
                          ["proportional_split", "Proportional Auto-Split (Dual Horizontal)"],
                          ["enable_header_box", "Show Header Pill / Reference Box"],
                          ["header_auto_width", "Auto-Fit Header Pill Width"],
                          ["show_primary_lang", "Show Primary Translation Only"],
                          ["swap_translations", "Swap Primary & Secondary Languages"],
                          ["enable_line_wrap", "Enable Line Wrap"],
                        ] as const
                      ).map(([k, lbl]) => (
                        <div className="form-check" key={k}>
                          <input
                            id={`tb-chk-${k}`}
                            className="form-check-input"
                            type="checkbox"
                            checked={Boolean(active[k])}
                            onChange={(e) => patchActive({ [k]: e.target.checked })}
                          />
                          <label htmlFor={`tb-chk-${k}`} className="form-check-label">{lbl}</label>
                        </div>
                      ))}

                      <div className="border-top pt-2 mt-1">
                        <div className="fw-semibold mb-1">Text 1 Box (L / T / R / B)</div>
                        <div className="row g-1">
                          {(
                            [
                              ["content1_left", active.content1_left, "Left"],
                              ["content1_top", active.content1_top, "Top"],
                              ["content1_right", active.content1_right, "Right"],
                              ["content1_bottom", active.content1_bottom, "Bottom"],
                            ] as const
                          ).map(([k, val, side]) => (
                            <div className="col-3" key={k}>
                              <input
                                id={`tb-box1-${k}`}
                                aria-label={`Text 1 ${side}`}
                                type="number"
                                className="form-control form-control-sm gc-tabular"
                                value={val}
                                onChange={(e) => patchActive({ [k]: Number(e.target.value) })}
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="fw-semibold mb-1">Text 2 Box (L / T / R / B)</div>
                        <div className="row g-1">
                          {(
                            [
                              ["content2_left", active.content2_left, "Left"],
                              ["content2_top", active.content2_top, "Top"],
                              ["content2_right", active.content2_right, "Right"],
                              ["content2_bottom", active.content2_bottom, "Bottom"],
                            ] as const
                          ).map(([k, val, side]) => (
                            <div className="col-3" key={k}>
                              <input
                                id={`tb-box2-${k}`}
                                aria-label={`Text 2 ${side}`}
                                type="number"
                                className="form-control form-control-sm gc-tabular"
                                value={val}
                                onChange={(e) => patchActive({ [k]: Number(e.target.value) })}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {tab === "typography" && (
                    <div className="d-flex flex-column gap-2">
                      <div className="row g-2">
                        <div className="col-6">
                          <label htmlFor="tb-primary-font" className="form-label mb-1">Primary Font</label>
                          <select
                            id="tb-primary-font"
                            className="form-select form-select-sm"
                            value={active.primary_font ?? ""}
                            onChange={(e) => patchActive({ primary_font: e.target.value })}
                          >
                            <option value="">Default (Baloo Thambi)</option>
                            {fonts.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-6">
                          <label htmlFor="tb-secondary-font" className="form-label mb-1">Secondary Font</label>
                          <select
                            id="tb-secondary-font"
                            className="form-select form-select-sm"
                            value={active.secondary_font ?? ""}
                            onChange={(e) => patchActive({ secondary_font: e.target.value })}
                          >
                            <option value="">Default (Baloo Thambi)</option>
                            {fonts.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="row g-2">
                        <div className="col-6">
                          <label htmlFor="tb-header-font" className="form-label mb-1">Header Font</label>
                          <select
                            id="tb-header-font"
                            className="form-select form-select-sm"
                            value={active.header_font ?? "Baloo Thambi"}
                            onChange={(e) => patchActive({ header_font: e.target.value })}
                          >
                            {fonts.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-6">
                          <label htmlFor="tb-font-weight" className="form-label mb-1 gc-tabular">Font Weight ({active.font_weight ?? 700})</label>
                          <select
                            id="tb-font-weight"
                            className="form-select form-select-sm"
                            value={active.font_weight ?? 700}
                            onChange={(e) => patchActive({ font_weight: Number(e.target.value) })}
                          >
                            <option value={400}>Regular (400)</option>
                            <option value={500}>Medium (500)</option>
                            <option value={600}>SemiBold (600)</option>
                            <option value={700}>Bold (700)</option>
                            <option value={800}>ExtraBold (800)</option>
                          </select>
                        </div>
                      </div>

                      <div className="row g-2">
                        <div className="col-6">
                          <label htmlFor="tb-max-font" className="form-label mb-0 gc-tabular">Max Font: {active.max_font_size}px</label>
                          <input
                            id="tb-max-font"
                            type="range"
                            className="form-range"
                            min={24}
                            max={180}
                            value={active.max_font_size}
                            onChange={(e) => patchActive({ max_font_size: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-6">
                          <label htmlFor="tb-min-font" className="form-label mb-0 gc-tabular">Min Font: {active.min_font_size ?? 22}px</label>
                          <input
                            id="tb-min-font"
                            type="range"
                            className="form-range"
                            min={12}
                            max={60}
                            value={active.min_font_size ?? 22}
                            onChange={(e) => patchActive({ min_font_size: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="row g-2">
                        <div className="col-6">
                          <label htmlFor="tb-line-height" className="form-label mb-0 gc-tabular">Line Height: {active.line_height || "1.26"}</label>
                          <input
                            id="tb-line-height"
                            type="range"
                            className="form-range"
                            min={0.9}
                            max={2.0}
                            step={0.05}
                            value={Number(active.line_height) || 1.26}
                            onChange={(e) => patchActive({ line_height: e.target.value })}
                          />
                        </div>
                        <div className="col-6">
                          <label htmlFor="tb-header-size" className="form-label mb-0 gc-tabular">Header Size: {active.header_font_size ?? 38}px</label>
                          <input
                            id="tb-header-size"
                            type="range"
                            className="form-range"
                            min={20}
                            max={72}
                            value={active.header_font_size ?? 38}
                            onChange={(e) => patchActive({ header_font_size: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="row g-2 align-items-center">
                        <div className="col-6">
                          <label htmlFor="tb-letter-space" className="form-label mb-0 gc-tabular">Letter Space: {active.letter_spacing ?? 0}px</label>
                          <input
                            id="tb-letter-space"
                            type="range"
                            className="form-range"
                            min={-2}
                            max={10}
                            step={0.5}
                            value={active.letter_spacing ?? 0}
                            onChange={(e) => patchActive({ letter_spacing: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-6">
                          <div className="form-check mt-2">
                            <input
                              id="tb-uppercase"
                              className="form-check-input"
                              type="checkbox"
                              checked={active.enable_uppercase}
                              onChange={(e) => patchActive({ enable_uppercase: e.target.checked })}
                            />
                            <label htmlFor="tb-uppercase" className="form-check-label">UPPERCASE TEXT</label>
                          </div>
                        </div>
                      </div>

                      <div className="border-top pt-2 row g-2 align-items-center">
                        <div className="col-4 form-check ps-4">
                          <input
                            id="tb-enable-outline"
                            className="form-check-input"
                            type="checkbox"
                            checked={active.enable_outline}
                            onChange={(e) => patchActive({ enable_outline: e.target.checked })}
                          />
                          <label htmlFor="tb-enable-outline" className="form-check-label">Outline</label>
                        </div>
                        <div className="col-5">
                          <input
                            id="tb-outline-width"
                            aria-label="Outline Width"
                            type="range"
                            className="form-range"
                            min={0}
                            max={10}
                            step={0.5}
                            value={active.outline_width ?? 4}
                            onChange={(e) => patchActive({ outline_width: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-3">
                          <input
                            id="tb-outline-color"
                            aria-label="Outline Color"
                            type="color"
                            className="form-control form-control-color form-control-sm w-100"
                            value={active.outline_color || "#000000"}
                            onChange={(e) => patchActive({ outline_color: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="row g-2 align-items-center">
                        <div className="col-4 form-check ps-4">
                          <input
                            id="tb-enable-shadow"
                            className="form-check-input"
                            type="checkbox"
                            checked={active.enable_shadow}
                            onChange={(e) => patchActive({ enable_shadow: e.target.checked })}
                          />
                          <label htmlFor="tb-enable-shadow" className="form-check-label">Shadow</label>
                        </div>
                        <div className="col-5">
                          <input
                            id="tb-shadow-blur"
                            aria-label="Shadow Blur"
                            type="range"
                            className="form-range"
                            min={0}
                            max={30}
                            value={active.shadow_blur ?? 14}
                            onChange={(e) => patchActive({ shadow_blur: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-3">
                          <input
                            id="tb-shadow-color"
                            aria-label="Shadow Color"
                            type="color"
                            className="form-control form-control-color form-control-sm w-100"
                            value={active.shadow_color || "#000000"}
                            onChange={(e) => patchActive({ shadow_color: e.target.value })}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {tab === "colors" && (
                    <div className="d-flex flex-column gap-2">
                      <div className="row g-2 align-items-center">
                        <div className="col-6">
                          <label htmlFor="tb-text1-color" className="form-label mb-1">Primary Text Color</label>
                          <div className="d-flex gap-1">
                            <input
                              id="tb-text1-color"
                              type="color"
                              className="form-control form-control-color form-control-sm"
                              value={active.text1_color_override || "#ffffff"}
                              onChange={(e) => patchActive({ text1_color_override: e.target.value })}
                            />
                            <button
                              type="button"
                              className="btn btn-outline-secondary btn-sm flex-grow-1"
                              onClick={() => patchActive({ text1_color_override: "" })}
                            >
                              {active.text1_color_override ? "Clear Override" : "Inherited"}
                            </button>
                          </div>
                        </div>
                        <div className="col-6">
                          <label htmlFor="tb-text2-color" className="form-label mb-1">Secondary Text Color</label>
                          <div className="d-flex gap-1">
                            <input
                              id="tb-text2-color"
                              type="color"
                              className="form-control form-control-color form-control-sm"
                              value={active.text2_color_override || "#ffffff"}
                              onChange={(e) => patchActive({ text2_color_override: e.target.value })}
                            />
                            <button
                              type="button"
                              className="btn btn-outline-secondary btn-sm flex-grow-1"
                              onClick={() => patchActive({ text2_color_override: "" })}
                            >
                              {active.text2_color_override ? "Clear Override" : "Inherited"}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="border-top pt-2">
                        <div className="fw-semibold mb-1">Header Pill Colors</div>
                        <div className="row g-2">
                          <div className="col-4">
                            <label htmlFor="tb-header-bg-color" className="form-label mb-0">Fill</label>
                            <input
                              id="tb-header-bg-color"
                              type="color"
                              className="form-control form-control-color form-control-sm w-100"
                              value={active.header_bg_color || "#ffffff"}
                              onChange={(e) => patchActive({ header_bg_color: e.target.value })}
                            />
                          </div>
                          <div className="col-4">
                            <label htmlFor="tb-header-text-color" className="form-label mb-0">Text</label>
                            <input
                              id="tb-header-text-color"
                              type="color"
                              className="form-control form-control-color form-control-sm w-100"
                              value={active.header_text_color || "#111827"}
                              onChange={(e) => patchActive({ header_text_color: e.target.value })}
                            />
                          </div>
                          <div className="col-4">
                            <label htmlFor="tb-header-bg-opacity" className="form-label mb-0 gc-tabular">Opacity: {Math.round((active.header_bg_opacity ?? 0.94) * 100)}%</label>
                            <input
                              id="tb-header-bg-opacity"
                              type="range"
                              className="form-range"
                              min={0.1}
                              max={1}
                              step={0.05}
                              value={active.header_bg_opacity ?? 0.94}
                              onChange={(e) => patchActive({ header_bg_opacity: Number(e.target.value) })}
                            />
                          </div>
                        </div>
                        <label htmlFor="tb-header-radius" className="form-label mb-0 mt-1 gc-tabular">Header Radius: {active.header_radius ?? 14}px</label>
                        <input
                          id="tb-header-radius"
                          type="range"
                          className="form-range"
                          min={0}
                          max={40}
                          value={active.header_radius ?? 14}
                          onChange={(e) => patchActive({ header_radius: Number(e.target.value) })}
                        />
                      </div>

                      <div className="border-top pt-2">
                        <div className="fw-semibold mb-1">Content Box &amp; Border</div>
                        <div className="d-flex gap-3 mb-2">
                          <div className="form-check">
                            <input
                              id="tb-enable-black-box"
                              className="form-check-input"
                              type="checkbox"
                              checked={active.enable_black_box}
                              onChange={(e) => patchActive({ enable_black_box: e.target.checked })}
                            />
                            <label htmlFor="tb-enable-black-box" className="form-check-label">Box Background</label>
                          </div>
                          <div className="form-check">
                            <input
                              id="tb-enable-border"
                              className="form-check-input"
                              type="checkbox"
                              checked={active.enable_border}
                              onChange={(e) => patchActive({ enable_border: e.target.checked })}
                            />
                            <label htmlFor="tb-enable-border" className="form-check-label">Box Border</label>
                          </div>
                        </div>
                        <div className="row g-2">
                          <div className="col-4">
                            <label htmlFor="tb-box-bg-color" className="form-label mb-0">Box Fill</label>
                            <input
                              id="tb-box-bg-color"
                              type="color"
                              className="form-control form-control-color form-control-sm w-100"
                              value={active.box_bg_color || "#000000"}
                              onChange={(e) => patchActive({ box_bg_color: e.target.value })}
                            />
                          </div>
                          <div className="col-4">
                            <label htmlFor="tb-box-border-color" className="form-label mb-0">Border Color</label>
                            <input
                              id="tb-box-border-color"
                              type="color"
                              className="form-control form-control-color form-control-sm w-100"
                              value={active.box_border_color || "#ffffff"}
                              onChange={(e) => patchActive({ box_border_color: e.target.value })}
                            />
                          </div>
                          <div className="col-4">
                            <label htmlFor="tb-box-bg-opacity" className="form-label mb-0 gc-tabular">Opacity: {Math.round((active.box_bg_opacity ?? 0.72) * 100)}%</label>
                            <input
                              id="tb-box-bg-opacity"
                              type="range"
                              className="form-range"
                              min={0.1}
                              max={1}
                              step={0.05}
                              value={active.box_bg_opacity ?? 0.72}
                              onChange={(e) => patchActive({ box_bg_opacity: Number(e.target.value) })}
                            />
                          </div>
                        </div>
                        <div className="row g-2 mt-1">
                          <div className="col-6">
                            <label htmlFor="tb-box-border-width" className="form-label mb-0 gc-tabular">Border Width: {active.box_border_width ?? 3}px</label>
                            <input
                              id="tb-box-border-width"
                              type="range"
                              className="form-range"
                              min={1}
                              max={10}
                              value={active.box_border_width ?? 3}
                              onChange={(e) => patchActive({ box_border_width: Number(e.target.value) })}
                            />
                          </div>
                          <div className="col-6">
                            <label htmlFor="tb-box-radius" className="form-label mb-0 gc-tabular">Corner Radius: {active.box_radius ?? 16}px</label>
                            <input
                              id="tb-box-radius"
                              type="range"
                              className="form-range"
                              min={0}
                              max={40}
                              value={active.box_radius ?? 16}
                              onChange={(e) => patchActive({ box_radius: Number(e.target.value) })}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {tab === "backdrop" && (
                    <div className="d-flex flex-column gap-2">
                      <div>
                        <label htmlFor="tb-overlay-scrim" className="form-label mb-0 gc-tabular">
                          Readability Scrim Darkening: {Math.round((active.overlay_scrim_opacity ?? 0) * 100)}%
                        </label>
                        <input
                          id="tb-overlay-scrim"
                          type="range"
                          className="form-range"
                          min={0}
                          max={0.85}
                          step={0.05}
                          value={active.overlay_scrim_opacity ?? 0}
                          onChange={(e) => patchActive({ overlay_scrim_opacity: Number(e.target.value) })}
                        />
                      </div>

                      <div>
                        <label htmlFor="tb-bg-override" className="form-label mb-1">Per-Theme Background Override</label>
                        <select
                          id="tb-bg-override"
                          className="form-select form-select-sm mb-2"
                          value={active.background_override ?? ""}
                          onChange={(e) => patchActive({ background_override: e.target.value })}
                        >
                          <option value="">Use Global Selected Background</option>
                          {GRADIENT_SWATCHES.filter((g) => g.value).map((g) => (
                            <option key={g.label} value={g.value}>
                              Gradient: {g.label}
                            </option>
                          ))}
                          {backgrounds.map((b) => (
                            <option key={b} value={b}>
                              Media: {b}
                            </option>
                          ))}
                        </select>

                        <div className="d-flex flex-wrap gap-1">
                          {GRADIENT_SWATCHES.map((g) => (
                            <button
                              key={g.label}
                              type="button"
                              className={`btn btn-sm ${
                                (active.background_override ?? "") === g.value
                                  ? "btn-primary"
                                  : "btn-outline-secondary"
                              }`}
                              onClick={() => patchActive({ background_override: g.value })}
                            >
                              {g.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {tab === "io" && (
                    <div className="d-flex flex-column gap-2">
                      <div className="d-flex gap-2">
                        <button
                          type="button"
                          className="btn btn-outline-primary btn-sm"
                          onClick={() => {
                            const out = JSON.stringify(drafts, null, 2);
                            setJsonText(out);
                            navigator.clipboard?.writeText(out);
                            setStatusMsg("Copied all themes JSON to clipboard");
                          }}
                        >
                          Export All Themes JSON
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm"
                          onClick={() => {
                            const out = JSON.stringify([active], null, 2);
                            setJsonText(out);
                            navigator.clipboard?.writeText(out);
                            setStatusMsg("Copied current preset JSON");
                          }}
                        >
                          Export Current
                        </button>
                      </div>
                      <textarea
                        id="tb-json-io"
                        aria-label="Theme JSON Import Export"
                        className="form-control form-control-sm font-monospace"
                        rows={10}
                        placeholder="Paste theme JSON array here and click Import..."
                        value={jsonText}
                        onChange={(e) => setJsonText(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          try {
                            const parsed = JSON.parse(jsonText);
                            const arr = Array.isArray(parsed) ? parsed : [parsed];
                            const normalized = arr.map((x) => normalizeThemePreset(x));
                            setDrafts((p) => [...p, ...normalized]);
                            setStatusMsg(`Imported ${normalized.length} theme(s)`);
                          } catch {
                            setStatusMsg("Invalid JSON format");
                          }
                        }}
                      >
                        Append Imported Themes
                      </button>
                      {statusMsg && <div className="text-info">{statusMsg}</div>}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="modal-footer py-2">
            <button type="button" className="btn btn-primary btn-sm" onClick={saveAll} disabled={saving}>
              {saving ? "SAVING..." : "SAVE ALL THEMES"}
            </button>
            <button
              type="button"
              className="btn btn-outline-danger btn-sm"
              disabled={drafts.length <= 1}
              onClick={() => {
                setDrafts((p) => p.filter((_, i) => i !== selectedIdx));
                setSelectedIdx((i) => Math.max(0, i - 1));
              }}
            >
              DELETE PRESET
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              CLOSE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
