import React, { useEffect, useMemo, useRef, useState } from "react";
import { apiJson } from "../lib/api";
import {
  CURATED_OBS_PRESETS,
  DEFAULT_OBS_STYLE,
  DEFAULT_SONG_OBS_STYLE,
  OBS_ANIMATIONS,
  OBS_ANIMATION_LABELS,
  OBS_CARD_VARIANTS,
  OBS_POSITIONS,
  OBS_POSITION_LABELS,
  OBS_VARIANT_LABELS,
  applyObsPresetToProfile,
  buildObsSceneUrl,
  findObsPreset,
  normalizeObsStyle,
  resolveObsOverlayParams,
} from "../lib/obsPresets";
import { DEFAULT_THEME_PRESET } from "../lib/themeDefaults";
import type {
  Justification,
  ObsAnimationKind,
  ObsBgMode,
  ObsCardVariant,
  ObsOverlayStyle,
  ObsPosition,
  ObsPreset,
  ObsSettings,
  PresentationState,
} from "../types";
import { ObsOverlayRenderer } from "./ObsOverlayRenderer";

type StudioTab = "presets" | "layout" | "typography" | "colors" | "ws_io";
type PreviewBackdrop = "sanctuary_cam" | "bright_stage" | "chroma_green" | "transparent_grid";
type PreviewSampleKind = "live" | "dual_verse" | "song";

const DEFAULT_FONTS = [
  "Baloo Thambi",
  "Baloo Thambi 2",
  "Noto Sans Tamil",
  "Mukta Malar",
  "Cabin",
  "Montserrat",
];

function slugifyPresetId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base || `custom_${Date.now()}`;
}

export interface ObsStudioModalProps {
  obs: ObsSettings;
  presentation: PresentationState | null;
  fonts?: string[];
  obsUrl?: string;
  lanObsUrl?: string;
  sampleSong?: {
    title: string;
    primary: string;
    secondary?: string | null;
    primary_font?: string;
    secondary_font?: string | null;
    copyright?: string;
    stanza_label?: string | null;
  } | null;
  onSaveObs: (updated: ObsSettings) => Promise<void>;
  onOpenObsWindow?: (query?: string) => void;
  onOpenBroadcastStudio?: () => void;
  onClose: () => void;
}

export function ObsStudioModal({
  obs,
  presentation,
  fonts = DEFAULT_FONTS,
  obsUrl = "/obs",
  lanObsUrl,
  sampleSong = null,
  onSaveObs,
  onOpenObsWindow,
  onOpenBroadcastStudio,
  onClose,
}: ObsStudioModalProps) {
  const [draft, setDraft] = useState<ObsSettings>(() => ({
    ...obs,
    enabled: obs.enabled !== false,
    verse_enable: obs.verse_enable !== false,
    song_enable: obs.song_enable !== false,
    song_separate: obs.song_separate !== false,
    song_position: obs.song_position ?? obs.position,
    song_show_secondary:
      typeof obs.song_show_secondary === "boolean" ? obs.song_show_secondary : false,
    song_max_lines: typeof obs.song_max_lines === "number" ? obs.song_max_lines : 2,
    style: normalizeObsStyle(obs.style),
    song_style: normalizeObsStyle(obs.song_style ?? DEFAULT_SONG_OBS_STYLE),
    custom_presets: [...(obs.custom_presets ?? [])],
  }));
  const [editProfile, setEditProfile] = useState<"verse" | "song">(() =>
    presentation?.is_live && presentation.mode.type === "lyrics" ? "song" : "verse"
  );
  const [tab, setTab] = useState<StudioTab>("presets");
  const [backdrop, setBackdrop] = useState<PreviewBackdrop>("sanctuary_cam");
  const [sampleKind, setSampleKind] = useState<PreviewSampleKind>(() =>
    presentation?.is_live &&
    !presentation.theme_only &&
    (presentation.mode.type === "verse" || presentation.mode.type === "lyrics")
      ? "live"
      : editProfile === "song"
        ? "song"
        : "dual_verse"
  );
  const [animReplayKey, setAnimReplayKey] = useState(0);
  const [customName, setCustomName] = useState("");
  const [customDesc, setCustomDesc] = useState("");
  const [jsonText, setJsonText] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [testingScene, setTestingScene] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const [stageBox, setStageBox] = useState({ w: 592, h: 333 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = () => {
      const w = el.clientWidth || 592;
      setStageBox({ w, h: Math.max(1, Math.round((w * 9) / 16)) });
    };
    sync();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const songSeparate = draft.song_separate !== false;
  const activePosition: ObsPosition =
    editProfile === "song" ? (draft.song_position ?? draft.position) : draft.position;
  const activeShowSecondary: boolean =
    editProfile === "song" ? (draft.song_show_secondary ?? false) : draft.show_secondary;
  const activeSongMaxLines: number =
    typeof draft.song_max_lines === "number" ? draft.song_max_lines : 2;
  const style = useMemo(
    () =>
      normalizeObsStyle(
        editProfile === "song" ? (draft.song_style ?? DEFAULT_SONG_OBS_STYLE) : draft.style
      ),
    [editProfile, draft.song_style, draft.style]
  );
  const fontOptions = fonts.length > 0 ? fonts : DEFAULT_FONTS;

  function patchDraft(patch: Partial<ObsSettings>) {
    setDraft((prev) => ({
      ...prev,
      ...patch,
      style: normalizeObsStyle(patch.style ?? prev.style),
      song_style: normalizeObsStyle(patch.song_style ?? prev.song_style ?? DEFAULT_SONG_OBS_STYLE),
    }));
  }

  function setProfilePosition(pos: ObsPosition) {
    if (editProfile === "song") {
      patchDraft({ song_separate: true, song_position: pos });
    } else {
      patchDraft({ position: pos });
    }
  }

  function setProfileShowSecondary(val: boolean) {
    if (editProfile === "song") {
      patchDraft({ song_separate: true, song_show_secondary: val });
    } else {
      patchDraft({ show_secondary: val });
    }
  }

  function patchStyle(patch: Partial<ObsOverlayStyle>) {
    if (editProfile === "song") {
      setDraft((prev) => ({
        ...prev,
        song_separate: true,
        song_style: normalizeObsStyle({
          ...(prev.song_style ?? DEFAULT_SONG_OBS_STYLE),
          ...patch,
        }),
      }));
    } else {
      setDraft((prev) => ({
        ...prev,
        style: normalizeObsStyle({ ...(prev.style ?? DEFAULT_OBS_STYLE), ...patch }),
      }));
    }
  }

  function switchEditProfile(next: "verse" | "song") {
    setEditProfile(next);
    setSampleKind(next === "song" ? "song" : "dual_verse");
    setAnimReplayKey((k) => k + 1);
  }

  const previewPresentation: PresentationState = useMemo(() => {
    if (sampleKind === "live" && presentation) {
      return presentation;
    }
    const base: PresentationState = {
      is_live: true,
      theme_only: false,
      theme: DEFAULT_THEME_PRESET,
      background_url: null,
      is_video_background: false,
      shaded_background: false,
      layer_color: "#000000",
      text1_color: "#ffffff",
      text2_color: "#cbd5e1",
      enable_transition: false,
      show_date: false,
      show_vv_logo: false,
      show_custom_logo: false,
      logo_line1: "GloryCast",
      logo_line2: "",
      revision: 900 + animReplayKey,
      mode:
        sampleKind === "song"
          ? {
              type: "lyrics",
              song_id: 1,
              title: sampleSong?.title || "துதிகளின் மத்தியில் வாசம் செய்யும்",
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
              copyright: sampleSong?.copyright || "Public Domain",
              show_title_header: true,
              show_slide_counter: true,
              stanza_label: sampleSong?.stanza_label ?? "Chorus",
              is_title_slide: false,
              show_copyright_footer: true,
            }
          : {
              type: "verse",
              book: 43,
              chapter: 3,
              verse: 16,
              ref_text: "யோவான் 3:16 · John 3:16",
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
    return base;
  }, [sampleKind, presentation, sampleSong, animReplayKey]);

  const previewObs = useMemo(() => {
    const modeType = previewPresentation.mode.type === "lyrics" ? "lyrics" : "verse";
    return resolveObsOverlayParams(draft, "", modeType);
  }, [draft, previewPresentation.mode.type]);

  const activeSceneUrl = useMemo(
    () =>
      buildObsSceneUrl(obsUrl, {
        only: editProfile,
        presetId: style.preset_id,
        bg: draft.bg_mode,
        pos: activePosition,
      }),
    [obsUrl, editProfile, style.preset_id, draft.bg_mode, activePosition]
  );

  const verseOnlyUrl = useMemo(() => buildObsSceneUrl(obsUrl, { only: "verse" }), [obsUrl]);
  const songOnlyUrl = useMemo(() => buildObsSceneUrl(obsUrl, { only: "song" }), [obsUrl]);

  async function saveSettings(closeAfter: boolean) {
    setSaving(true);
    try {
      const payload: ObsSettings = {
        ...draft,
        style: normalizeObsStyle(draft.style),
        song_style: normalizeObsStyle(draft.song_style ?? DEFAULT_SONG_OBS_STYLE),
        custom_presets: draft.custom_presets ?? [],
      };
      await onSaveObs(payload);
      setStatusMsg("OBS overlay settings synced live.");
      if (closeAfter) {
        onClose();
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to save OBS settings");
    } finally {
      setSaving(false);
    }
  }

  function handleSaveCustomPreset() {
    const cleanName = customName.trim();
    if (!cleanName) {
      setStatusMsg("Enter a preset name first.");
      return;
    }
    const existing = draft.custom_presets ?? [];
    const baseId = slugifyPresetId(cleanName);
    const matchesExisting = existing.find((p) => p.id === baseId || p.name.toLowerCase() === cleanName.toLowerCase());
    const id = matchesExisting ? matchesExisting.id : baseId;
    const nextPreset: ObsPreset = {
      id,
      name: cleanName,
      description: customDesc.trim() || `${OBS_VARIANT_LABELS[style.variant]} · ${OBS_POSITION_LABELS[activePosition]}`,
      position: activePosition,
      style: { ...style, preset_id: id },
    };

    const nextList = matchesExisting
      ? existing.map((p) => (p.id === id ? nextPreset : p))
      : [...existing, nextPreset];

    setDraft((prev) => ({
      ...prev,
      ...(editProfile === "song"
        ? { song_separate: true, song_style: nextPreset.style }
        : { style: nextPreset.style }),
      custom_presets: nextList,
    }));
    setCustomName("");
    setCustomDesc("");
    setStatusMsg(`${matchesExisting ? "Updated" : "Saved"} custom preset "${cleanName}".`);
  }

  async function handleTestScene(sceneName: string) {
    const clean = sceneName.trim();
    if (!clean) {
      setStatusMsg("Enter an OBS scene name before testing.");
      return;
    }
    setTestingScene(clean);
    setStatusMsg(null);
    try {
      await onSaveObs({
        ...draft,
        style: normalizeObsStyle(draft.style),
        song_style: normalizeObsStyle(draft.song_style ?? DEFAULT_SONG_OBS_STYLE),
        custom_presets: draft.custom_presets ?? [],
      });
      await apiJson<{ ok: boolean }>("/api/obs/test", "POST", { scene_name: clean });
      setStatusMsg(`Triggered OBS scene "${clean}".`);
    } catch (err) {
      setStatusMsg(`OBS WebSocket error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setTestingScene(null);
    }
  }

  function renderPreviewBackdrop() {
    if (backdrop === "chroma_green") {
      return <div className="position-absolute top-0 start-0 w-100 h-100" style={{ backgroundColor: "#00b140" }} />;
    }
    if (backdrop === "transparent_grid") {
      return (
        <div
          className="position-absolute top-0 start-0 w-100 h-100"
          style={{
            backgroundColor: "#111827",
            backgroundImage:
              "linear-gradient(45deg, #1f2937 25%, transparent 25%), linear-gradient(-45deg, #1f2937 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1f2937 75%), linear-gradient(-45deg, transparent 75%, #1f2937 75%)",
            backgroundSize: "24px 24px",
            backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0",
          }}
        />
      );
    }
    if (backdrop === "bright_stage") {
      return (
        <div
          className="position-absolute top-0 start-0 w-100 h-100"
          style={{
            background:
              "radial-gradient(circle at 50% 25%, #ffffff 0%, #e2e8f0 48%, #cbd5e1 100%)",
          }}
        >
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: "50%",
              transform: "translateX(-50%)",
              width: "34%",
              height: "52%",
              background: "linear-gradient(180deg, rgba(148,163,184,0.32) 0%, rgba(100,116,139,0.52) 100%)",
              borderRadius: "48% 48% 0 0",
            }}
          />
        </div>
      );
    }
    // Simulated warm dark sanctuary camera feed
    return (
      <div
        className="position-absolute top-0 start-0 w-100 h-100"
        style={{
          background:
            "radial-gradient(circle at 22% 18%, rgba(245, 158, 11, 0.24), transparent 42%), radial-gradient(circle at 78% 15%, rgba(56, 189, 248, 0.22), transparent 46%), linear-gradient(180deg, #0b1020 0%, #171321 55%, #09090b 100%)",
        }}
      >
        {/* Subtle sanctuary stage lights & speaker silhouette */}
        <div
          style={{
            position: "absolute",
            top: "12%",
            left: "50%",
            transform: "translateX(-50%)",
            width: "52%",
            height: "14%",
            borderBottom: "1px solid rgba(255,255,255,0.08)",
            display: "flex",
            justifyContent: "space-around",
            alignItems: "flex-start",
          }}
        >
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                backgroundColor: i === 1 ? "rgba(251, 191, 36, 0.55)" : "rgba(96, 165, 250, 0.45)",
                boxShadow: "0 0 18px 6px rgba(251, 191, 36, 0.2)",
              }}
            />
          ))}
        </div>
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: "50%",
            transform: "translateX(-50%)",
            width: "26%",
            height: "48%",
            background: "linear-gradient(180deg, rgba(15, 23, 42, 0.8) 0%, rgba(2, 6, 23, 0.95) 100%)",
            borderRadius: "46% 46% 0 0",
            boxShadow: "0 -8px 32px rgba(245, 158, 11, 0.12)",
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="modal d-block show"
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="OBS Overlay Studio Builder"
      style={{ backgroundColor: "rgba(0,0,0,0.78)" }}
    >
      <div className="modal-dialog modal-xl modal-dialog-scrollable" style={{ maxWidth: "1220px" }}>
        <div className="modal-content">
          <div className="modal-header py-2">
            <h5 className="modal-title fs-6 fw-bold d-flex align-items-center gap-2">
              <i className="bi-broadcast-pin text-primary" />
              <span>OBS Overlay Studio Builder</span>
              <span className="badge text-bg-secondary fw-normal" style={{ fontSize: "0.7rem" }}>
                {editProfile === "song" ? "Song Overlay" : "Verse Overlay"} · {OBS_VARIANT_LABELS[style.variant]} · {OBS_POSITION_LABELS[activePosition]}
              </span>
            </h5>
            {onOpenBroadcastStudio && (
              <button
                id="obs-open-broadcast-studio-btn"
                type="button"
                className="btn btn-outline-info btn-sm ms-auto me-2"
                onClick={onOpenBroadcastStudio}
                title="Switch to Berachah Broadcast Overlays Studio (Ticker, Lower-Third, Contact, Banner)"
              >
                <i className="bi-layers me-1" />
                Broadcast Overlays (/overlay)
              </button>
            )}
            <button
              id="obs-studio-close-x"
              type="button"
              className="btn-close"
              aria-label="Close OBS Overlay Studio"
              onClick={onClose}
            />
          </div>

          <div className="modal-body p-3">
            <div className="row g-3">
              {/* LEFT PANE: LIVE 16:9 BROADCAST SIMULATOR */}
              <div className="col-lg-7 d-flex flex-column gap-2">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <div className="d-flex align-items-center gap-2">
                    <label htmlFor="obs-preview-backdrop" className="form-label mb-0 small text-body-secondary">
                      Camera
                    </label>
                    <select
                      id="obs-preview-backdrop"
                      aria-label="Preview Camera Backdrop"
                      className="form-select form-select-sm"
                      style={{ width: 176 }}
                      value={backdrop}
                      onChange={(e) => setBackdrop(e.target.value as PreviewBackdrop)}
                    >
                      <option value="sanctuary_cam">Mock Sanctuary Cam</option>
                      <option value="bright_stage">Bright Stage Test</option>
                      <option value="chroma_green">Chroma Green (#00b140)</option>
                      <option value="transparent_grid">Transparent Grid</option>
                    </select>
                  </div>

                  <div className="d-flex align-items-center gap-2">
                    <label htmlFor="obs-preview-sample" className="form-label mb-0 small text-body-secondary">
                      Sample
                    </label>
                    <select
                      id="obs-preview-sample"
                      aria-label="Preview Sample Content"
                      className="form-select form-select-sm"
                      style={{ width: 196 }}
                      value={sampleKind}
                      onChange={(e) => setSampleKind(e.target.value as PreviewSampleKind)}
                    >
                      <option value="live">Active Live Output</option>
                      <option value="dual_verse">Sample Tamil/English Verse</option>
                      <option value="song">Sample Worship Song</option>
                    </select>
                    <button
                      id="obs-replay-anim"
                      type="button"
                      aria-label="Replay Entrance Animation"
                      className="btn btn-outline-secondary btn-sm"
                      onClick={() => setAnimReplayKey((k) => k + 1)}
                    >
                      <i className="bi-play-fill me-1" />
                      Motion
                    </button>
                  </div>
                </div>

                {/* 16:9 Live Preview Frame */}
                <div
                  ref={stageRef}
                  className="position-relative border rounded overflow-hidden shadow w-100"
                  style={{ aspectRatio: "16 / 9" }}
                >
                  {renderPreviewBackdrop()}
                  <div className="position-relative w-100 h-100" style={{ zIndex: 2 }}>
                    <ObsOverlayRenderer
                      obs={previewObs}
                      presentation={previewPresentation}
                      width={stageBox.w}
                      height={stageBox.h}
                      previewMode
                      animationReplayKey={animReplayKey}
                      linesOverrideApplied={activeSongMaxLines !== (obs.song_max_lines ?? 2)}
                    />
                  </div>
                  <div
                    className="position-absolute top-0 start-0 m-2 px-2 py-0.5 rounded bg-black/55 border border-white/15 text-light gc-tabular"
                    style={{ fontSize: "0.66rem", zIndex: 3, pointerEvents: "none" }}
                  >
                    1920x1080 WYSIWYG · {OBS_ANIMATION_LABELS[style.animation]}
                  </div>
                </div>

                {/* OBS URL + Quick Copy / Open + Test Signal + Save Custom Preset */}
                <div className="gc-elevated p-2 d-flex flex-column gap-2">
                  <div className="input-group input-group-sm">
                    <span className="input-group-text">Same-PC URL</span>
                    <input
                      id="obs-studio-url"
                      aria-label="OBS Scene Browser Source URL"
                      type="text"
                      className="form-control font-monospace"
                      value={activeSceneUrl}
                      readOnly
                    />
                    <button
                      id="obs-copy-url-btn"
                      type="button"
                      aria-label="Copy Smart Auto OBS URL"
                      className="btn btn-secondary"
                      title="Single URL that auto-switches between Bible and Song OBS profiles"
                      onClick={() => {
                        navigator.clipboard?.writeText(obsUrl);
                        setStatusMsg(`Copied auto-switching OBS URL: ${obsUrl}`);
                      }}
                    >
                      Copy /obs
                    </button>
                    <button
                      id="obs-test-signal-btn"
                      type="button"
                      aria-label="Toggle Test Overlay in OBS"
                      className={`btn ${draft.test_overlay ? "btn-warning" : "btn-outline-info"}`}
                      onClick={() => {
                        const nextVal = !draft.test_overlay;
                        patchDraft({ test_overlay: nextVal });
                        void onSaveObs({
                          ...draft,
                          style: normalizeObsStyle(draft.style),
                          song_style: normalizeObsStyle(draft.song_style ?? DEFAULT_SONG_OBS_STYLE),
                          custom_presets: draft.custom_presets ?? [],
                          test_overlay: nextVal,
                        });
                        setStatusMsg(
                          nextVal
                            ? "Test lower-third is now broadcasting on /obs (1920x1080)."
                            : "OBS test signal turned off."
                        );
                      }}
                    >
                      {draft.test_overlay ? "Stop Test" : "Test on OBS"}
                    </button>
                    <button
                      id="obs-open-live-btn"
                      type="button"
                      aria-label="Open Live OBS Window"
                      className="btn btn-primary"
                      onClick={() => {
                        if (onOpenObsWindow) {
                          onOpenObsWindow();
                        } else {
                          window.open(activeSceneUrl, "_blank", "noopener,noreferrer");
                        }
                      }}
                    >
                      Open /obs
                    </button>
                  </div>

                  <div className="d-flex flex-wrap gap-1.5">
                    <button
                      id="obs-copy-verse-url-btn"
                      type="button"
                      aria-label="Copy Bible Verse Only OBS URL"
                      className="btn btn-outline-secondary btn-sm flex-grow-1"
                      title="Only displays Bible verses using the Bible OBS profile"
                      onClick={() => {
                        navigator.clipboard?.writeText(verseOnlyUrl);
                        setStatusMsg(`Copied Verse-only OBS URL: ${verseOnlyUrl}`);
                      }}
                    >
                      Copy Verse URL (?only=verse)
                    </button>
                    <button
                      id="obs-copy-song-url-btn"
                      type="button"
                      aria-label="Copy Song Lyrics Only OBS URL"
                      className="btn btn-outline-secondary btn-sm flex-grow-1"
                      title="Only displays Worship song lyrics using the Song OBS profile"
                      onClick={() => {
                        navigator.clipboard?.writeText(songOnlyUrl);
                        setStatusMsg(`Copied Song-only OBS URL: ${songOnlyUrl}`);
                      }}
                    >
                      Copy Song URL (?only=song)
                    </button>
                    {lanObsUrl && lanObsUrl !== obsUrl && (
                      <button
                        id="obs-copy-lan-url-btn"
                        type="button"
                        aria-label="Copy LAN OBS URL"
                        className="btn btn-outline-secondary btn-sm"
                        onClick={() => {
                          navigator.clipboard?.writeText(lanObsUrl);
                          setStatusMsg(`Copied LAN URL (2nd PC): ${lanObsUrl}`);
                        }}
                      >
                        Copy LAN
                      </button>
                    )}
                    <button
                      id="obs-copy-scene-url-btn"
                      type="button"
                      aria-label="Copy Preset Scene URL"
                      className="btn btn-outline-primary btn-sm"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeSceneUrl);
                        setStatusMsg(`Copied ${editProfile} scene URL with ?preset= override.`);
                      }}
                    >
                      Copy Scene
                    </button>
                  </div>

                  <div className="row g-2 align-items-center">
                    <div className="col-sm-5">
                      <input
                        id="obs-custom-preset-name"
                        aria-label="Custom Preset Name"
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="New custom preset name..."
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                      />
                    </div>
                    <div className="col-sm-4">
                      <input
                        id="obs-custom-preset-desc"
                        aria-label="Custom Preset Description"
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="Short description (optional)"
                        value={customDesc}
                        onChange={(e) => setCustomDesc(e.target.value)}
                      />
                    </div>
                    <div className="col-sm-3 d-grid">
                      <button
                        id="obs-save-custom-btn"
                        type="button"
                        aria-label="Save Custom Preset"
                        className="btn btn-outline-primary btn-sm"
                        onClick={handleSaveCustomPreset}
                      >
                        + Save Preset
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* RIGHT PANE: PROFILE SWITCHER + 5 STUDIO CUSTOMIZER TABS */}
              <div className="col-lg-5 d-flex flex-column">
                <div className="gc-elevated p-2 mb-2 d-flex flex-column gap-1.5">
                  <div className="btn-group btn-group-sm w-100" role="group" aria-label="OBS Overlay Profile Target">
                    <button
                      id="obs-target-verse"
                      type="button"
                      aria-pressed={editProfile === "verse"}
                      className={`btn ${editProfile === "verse" ? "btn-primary" : "btn-outline-secondary"}`}
                      onClick={() => switchEditProfile("verse")}
                    >
                      <i className="bi-book me-1" />
                      Bible Verse Overlay
                    </button>
                    <button
                      id="obs-target-song"
                      type="button"
                      aria-pressed={editProfile === "song"}
                      className={`btn ${editProfile === "song" ? "btn-primary" : "btn-outline-secondary"}`}
                      onClick={() => switchEditProfile("song")}
                    >
                      <i className="bi-music-note-beamed me-1" />
                      Song Lyrics Overlay
                    </button>
                  </div>
                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 small px-1">
                    <div className="d-flex flex-wrap align-items-center gap-3">
                      <div className="form-check form-switch mb-0">
                        <input
                          id="obs-master-enable"
                          className="form-check-input"
                          type="checkbox"
                          checked={draft.enabled !== false}
                          onChange={(e) => patchDraft({ enabled: e.target.checked })}
                        />
                        <label htmlFor="obs-master-enable" className="form-check-label fw-semibold">
                          OBS Enabled
                        </label>
                      </div>
                      <div className="form-check mb-0">
                        <input
                          id="obs-mode-enable"
                          className="form-check-input"
                          type="checkbox"
                          checked={
                            editProfile === "song"
                              ? draft.song_enable !== false
                              : draft.verse_enable !== false
                          }
                          onChange={(e) =>
                            patchDraft(
                              editProfile === "song"
                                ? { song_enable: e.target.checked }
                                : { verse_enable: e.target.checked }
                            )
                          }
                        />
                        <label htmlFor="obs-mode-enable" className="form-check-label">
                          Show {editProfile === "song" ? "Songs" : "Verses"}
                        </label>
                      </div>
                      <div className="form-check mb-0">
                        <input
                          id="obs-song-separate"
                          className="form-check-input"
                          type="checkbox"
                          checked={songSeparate}
                          onChange={(e) => patchDraft({ song_separate: e.target.checked })}
                        />
                        <label htmlFor="obs-song-separate" className="form-check-label">
                          Separate Song Style
                        </label>
                      </div>
                    </div>
                    {editProfile === "song" && (
                      <button
                        id="obs-copy-verse-to-song"
                        type="button"
                        className="btn btn-outline-secondary btn-sm py-0 px-2"
                        onClick={() => {
                          patchDraft({
                            song_separate: true,
                            song_position: draft.position,
                            song_show_secondary: draft.show_secondary,
                            song_style: normalizeObsStyle(draft.style),
                          });
                          setStatusMsg("Copied Bible Verse OBS style to Song Lyrics OBS profile.");
                        }}
                      >
                        Copy from Verse
                      </button>
                    )}
                  </div>
                </div>

                <ul className="nav gc-nav-pills nav-fill small" role="tablist">
                  {(
                    [
                      ["presets", "Presets"],
                      ["layout", "Layout"],
                      ["typography", "Type"],
                      ["colors", "Glass & Color"],
                      ["ws_io", "WS & JSON"],
                    ] as const
                  ).map(([id, lbl]) => (
                    <li className="nav-item" key={id} role="presentation">
                      <button
                        id={`obs-tab-${id}`}
                        type="button"
                        role="tab"
                        aria-selected={tab === id}
                        aria-label={`${lbl} Tab`}
                        className={`nav-link py-1 px-2 ${tab === id ? "active" : ""}`}
                        onClick={() => setTab(id)}
                      >
                        {lbl}
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="gc-tab-pane p-2.5 flex-grow-1 overflow-auto small" style={{ maxHeight: 455 }}>
                  {/* TAB 1: PRESETS */}
                  {tab === "presets" && (
                    <div className="d-flex flex-column gap-2">
                      {(draft.custom_presets ?? []).length > 0 && (
                        <div>
                          <div className="fw-semibold text-info mb-1">
                            Saved Custom Presets ({(draft.custom_presets ?? []).length})
                          </div>
                          <div className="d-flex flex-column gap-1.5 mb-2">
                            {(draft.custom_presets ?? []).map((p) => {
                              const active = style.preset_id === p.id;
                              return (
                                <div
                                  key={p.id}
                                  className={`gc-elevated p-2 d-flex justify-content-between align-items-center gap-2 ${
                                    active ? "border-primary" : ""
                                  }`}
                                >
                                  <div className="min-w-0 flex-grow-1">
                                    <div className="fw-semibold text-truncate d-flex align-items-center gap-2">
                                      <span
                                        style={{
                                          width: 10,
                                          height: 10,
                                          borderRadius: "50%",
                                          backgroundColor: p.style.accent_color,
                                          display: "inline-block",
                                          flexShrink: 0,
                                        }}
                                      />
                                      <span className="text-truncate">{p.name}</span>
                                    </div>
                                    <div className="text-body-secondary text-truncate" style={{ fontSize: "0.72rem" }}>
                                      {p.description || OBS_VARIANT_LABELS[p.style.variant]}
                                    </div>
                                  </div>
                                  <div className="btn-group btn-group-sm flex-shrink-0">
                                    <button
                                      id={`obs-apply-custom-${p.id}`}
                                      type="button"
                                      aria-label={`Apply custom preset ${p.name}`}
                                      className={`btn ${active ? "btn-primary" : "btn-outline-primary"}`}
                                      onClick={() => {
                                        setDraft((prev) => applyObsPresetToProfile(prev, p, editProfile));
                                        setAnimReplayKey((k) => k + 1);
                                      }}
                                    >
                                      {active ? "Active" : "Apply"}
                                    </button>
                                    <button
                                      id={`obs-update-custom-${p.id}`}
                                      type="button"
                                      aria-label={`Overwrite custom preset ${p.name}`}
                                      className="btn btn-outline-secondary"
                                      title="Update preset with current style"
                                      onClick={() => {
                                        const updated: ObsPreset = {
                                          ...p,
                                          position: activePosition,
                                          style: { ...style, preset_id: p.id },
                                        };
                                        patchDraft({
                                          ...(editProfile === "song"
                                            ? { song_separate: true, song_style: updated.style }
                                            : { style: updated.style }),
                                          custom_presets: (draft.custom_presets ?? []).map((x) =>
                                            x.id === p.id ? updated : x
                                          ),
                                        });
                                        setStatusMsg(`Updated "${p.name}" with current style.`);
                                      }}
                                    >
                                      Update
                                    </button>
                                    <button
                                      id={`obs-delete-custom-${p.id}`}
                                      type="button"
                                      aria-label={`Delete custom preset ${p.name}`}
                                      className="btn btn-outline-danger"
                                      onClick={() => {
                                        patchDraft({
                                          custom_presets: (draft.custom_presets ?? []).filter((x) => x.id !== p.id),
                                        });
                                        setStatusMsg(`Deleted "${p.name}".`);
                                      }}
                                    >
                                      Del
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="fw-semibold">Curated Broadcast Presets ({CURATED_OBS_PRESETS.length})</div>
                      <div className="d-flex flex-column gap-1.5">
                        {CURATED_OBS_PRESETS.map((preset) => {
                          const isCurrent = style.preset_id === preset.id;
                          return (
                            <button
                              key={preset.id}
                              id={`obs-preset-card-${preset.id}`}
                              type="button"
                              aria-label={`Apply preset ${preset.name}`}
                              aria-pressed={isCurrent}
                              className={`btn btn-sm text-start d-flex justify-content-between align-items-center gap-2 ${
                                isCurrent ? "btn-primary" : "btn-outline-secondary"
                              }`}
                              onClick={() => {
                                setDraft((prev) => applyObsPresetToProfile(prev, preset, editProfile));
                                setAnimReplayKey((k) => k + 1);
                              }}
                            >
                              <div className="d-flex align-items-center gap-2 min-w-0">
                                <span
                                  style={{
                                    width: 14,
                                    height: 28,
                                    borderRadius: 4,
                                    background: `linear-gradient(135deg, ${preset.style.bg_color}, ${preset.style.bg_color_secondary})`,
                                    borderLeft: `3px solid ${preset.style.accent_color}`,
                                    flexShrink: 0,
                                  }}
                                />
                                <div className="min-w-0">
                                  <div className="fw-semibold text-truncate">{preset.name}</div>
                                  <div
                                    className={`text-truncate ${isCurrent ? "text-light opacity-75" : "text-body-secondary"}`}
                                    style={{ fontSize: "0.7rem" }}
                                  >
                                    {preset.description}
                                  </div>
                                </div>
                              </div>
                              <span className="badge text-bg-dark border border-white/10 flex-shrink-0">
                                {OBS_POSITION_LABELS[preset.position ?? "bottom_third"]}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* TAB 2: LAYOUT & MOTION */}
                  {tab === "layout" && (
                    <div className="d-flex flex-column gap-2.5">
                      <div>
                        <div className="form-label mb-1 fw-semibold">Screen Anchor Position</div>
                        <div className="row g-1" role="group" aria-label="OBS Overlay Position Grid">
                          {(
                            [
                              "top_left",
                              "top_third",
                              "top_right",
                              "full_overlay",
                              "bottom_left",
                              "bottom_third",
                              "bottom_right",
                            ] as ObsPosition[]
                          ).map((pos) => (
                            <div className={pos === "full_overlay" ? "col-12" : "col-4"} key={pos}>
                              <button
                                id={`obs-pos-${pos}`}
                                type="button"
                                aria-label={`Position ${OBS_POSITION_LABELS[pos]}`}
                                aria-pressed={activePosition === pos}
                                className={`btn btn-sm w-100 ${
                                  activePosition === pos ? "btn-primary" : "btn-outline-secondary"
                                }`}
                                onClick={() => setProfilePosition(pos)}
                              >
                                {OBS_POSITION_LABELS[pos]}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>

                      {editProfile === "song" && (
                        <div>
                          <label htmlFor="obs-song-max-lines" className="form-label mb-1 fw-semibold">
                            OBS Song Line Limit
                          </label>
                          <select
                            id="obs-song-max-lines"
                            aria-label="OBS Song Line Limit"
                            className="form-select form-select-sm"
                            value={activeSongMaxLines}
                            onChange={(e) => patchDraft({ song_max_lines: Number(e.target.value) })}
                          >
                            <option value={2}>2 Lines per Screen (Recommended)</option>
                            <option value={1}>1 Line per Screen</option>
                            <option value={0}>Full Stanza (Unsplit)</option>
                          </select>
                          <div className="form-text mt-1" style={{ fontSize: "0.7rem" }}>
                            Stageview stays on the full stanza while Next/Space advances OBS 2 lines at a time with automatic single-line width fit.
                          </div>
                        </div>
                      )}

                      <div className="row g-2">
                        <div className="col-6">
                          <label htmlFor="obs-variant" className="form-label mb-1">
                            Card Variant
                          </label>
                          <select
                            id="obs-variant"
                            className="form-select form-select-sm"
                            value={style.variant}
                            onChange={(e) => patchStyle({ variant: e.target.value as ObsCardVariant })}
                          >
                            {OBS_CARD_VARIANTS.map((v) => (
                              <option key={v} value={v}>
                                {OBS_VARIANT_LABELS[v]}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-6">
                          <label htmlFor="obs-animation" className="form-label mb-1">
                            Entrance Motion
                          </label>
                          <select
                            id="obs-animation"
                            className="form-select form-select-sm"
                            value={style.animation}
                            onChange={(e) => {
                              patchStyle({ animation: e.target.value as ObsAnimationKind });
                              setAnimReplayKey((k) => k + 1);
                            }}
                          >
                            {OBS_ANIMATIONS.map((a) => (
                              <option key={a} value={a}>
                                {OBS_ANIMATION_LABELS[a]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="row g-2">
                        <div className="col-6">
                          <label htmlFor="obs-bg-mode-select" className="form-label mb-1">
                            Output Background
                          </label>
                          <select
                            id="obs-bg-mode-select"
                            className="form-select form-select-sm"
                            value={draft.bg_mode}
                            onChange={(e) => patchDraft({ bg_mode: e.target.value as ObsBgMode })}
                          >
                            <option value="transparent">Transparent Alpha</option>
                            <option value="green_screen">Chroma Green (#00b140)</option>
                          </select>
                        </div>
                        <div className="col-6 d-flex align-items-end pb-1">
                          <div className="form-check">
                            <input
                              id="obs-show-secondary"
                              className="form-check-input"
                              type="checkbox"
                              checked={activeShowSecondary}
                              onChange={(e) => setProfileShowSecondary(e.target.checked)}
                            />
                            <label htmlFor="obs-show-secondary" className="form-check-label">
                              Show Secondary Language
                            </label>
                          </div>
                        </div>
                      </div>

                      <div className="row g-2">
                        <div className="col-6">
                          <label htmlFor="obs-max-width" className="form-label mb-0 gc-tabular">
                            Max Width: {style.max_width_pct}%
                          </label>
                          <input
                            id="obs-max-width"
                            type="range"
                            className="form-range"
                            min={50}
                            max={100}
                            value={style.max_width_pct}
                            onChange={(e) => patchStyle({ max_width_pct: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-6">
                          <label htmlFor="obs-edge-margin" className="form-label mb-0 gc-tabular">
                            Edge Margin: {style.edge_margin_px}px
                          </label>
                          <input
                            id="obs-edge-margin"
                            type="range"
                            className="form-range"
                            min={12}
                            max={140}
                            value={style.edge_margin_px}
                            onChange={(e) => patchStyle({ edge_margin_px: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="row g-2">
                        <div className="col-4">
                          <label htmlFor="obs-padding-x" className="form-label mb-0 gc-tabular">
                            Pad X: {style.padding_x_px}px
                          </label>
                          <input
                            id="obs-padding-x"
                            type="range"
                            className="form-range"
                            min={8}
                            max={96}
                            value={style.padding_x_px}
                            onChange={(e) => patchStyle({ padding_x_px: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-4">
                          <label htmlFor="obs-padding-y" className="form-label mb-0 gc-tabular">
                            Pad Y: {style.padding_y_px}px
                          </label>
                          <input
                            id="obs-padding-y"
                            type="range"
                            className="form-range"
                            min={6}
                            max={72}
                            value={style.padding_y_px}
                            onChange={(e) => patchStyle({ padding_y_px: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-4">
                          <label htmlFor="obs-border-radius" className="form-label mb-0 gc-tabular">
                            Radius: {style.border_radius_px}px
                          </label>
                          <input
                            id="obs-border-radius"
                            type="range"
                            className="form-range"
                            min={0}
                            max={48}
                            value={style.border_radius_px}
                            onChange={(e) => patchStyle({ border_radius_px: Number(e.target.value) })}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: TYPOGRAPHY */}
                  {tab === "typography" && (
                    <div className="d-flex flex-column gap-2">
                      <div className="row g-1">
                        <div className="col-6">
                          <div className="form-check">
                            <input
                              id="obs-show-header-badge"
                              className="form-check-input"
                              type="checkbox"
                              checked={style.show_header_badge}
                              onChange={(e) => patchStyle({ show_header_badge: e.target.checked })}
                            />
                            <label htmlFor="obs-show-header-badge" className="form-check-label">
                              Header Reference Pill
                            </label>
                          </div>
                        </div>
                        <div className="col-6">
                          <div className="form-check">
                            <input
                              id="obs-header-uppercase"
                              className="form-check-input"
                              type="checkbox"
                              checked={style.header_uppercase}
                              onChange={(e) => patchStyle({ header_uppercase: e.target.checked })}
                            />
                            <label htmlFor="obs-header-uppercase" className="form-check-label">
                              Badge Uppercase
                            </label>
                          </div>
                        </div>
                        <div className="col-6">
                          <div className="form-check">
                            <input
                              id="obs-typo-show-secondary"
                              className="form-check-input"
                              type="checkbox"
                              checked={activeShowSecondary}
                              onChange={(e) => setProfileShowSecondary(e.target.checked)}
                            />
                            <label htmlFor="obs-typo-show-secondary" className="form-check-label">
                              Secondary Translation
                            </label>
                          </div>
                        </div>
                        <div className="col-6">
                          <div className="form-check">
                            <input
                              id="obs-show-copyright"
                              className="form-check-input"
                              type="checkbox"
                              checked={style.show_copyright}
                              onChange={(e) => patchStyle({ show_copyright: e.target.checked })}
                            />
                            <label htmlFor="obs-show-copyright" className="form-check-label">
                              Copyright Footer
                            </label>
                          </div>
                        </div>
                      </div>

                      <div className="row g-2">
                        <div className="col-6">
                          <label htmlFor="obs-text-align" className="form-label mb-1">
                            Text Alignment
                          </label>
                          <select
                            id="obs-text-align"
                            className="form-select form-select-sm"
                            value={style.text_align}
                            onChange={(e) => patchStyle({ text_align: e.target.value as Justification })}
                          >
                            <option value="left">Left</option>
                            <option value="center">Center</option>
                            <option value="right">Right</option>
                          </select>
                        </div>
                        <div className="col-6">
                          <label htmlFor="obs-primary-weight" className="form-label mb-1">
                            Primary Font Weight
                          </label>
                          <select
                            id="obs-primary-weight"
                            className="form-select form-select-sm"
                            value={style.primary_weight}
                            onChange={(e) => patchStyle({ primary_weight: Number(e.target.value) })}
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
                          <label htmlFor="obs-primary-font" className="form-label mb-1">
                            Primary Font
                          </label>
                          <select
                            id="obs-primary-font"
                            className="form-select form-select-sm"
                            value={style.primary_font}
                            onChange={(e) => patchStyle({ primary_font: e.target.value })}
                          >
                            <option value="">Auto (Song / Baloo Thambi)</option>
                            {fontOptions.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="col-6">
                          <label htmlFor="obs-secondary-font" className="form-label mb-1">
                            Secondary Font
                          </label>
                          <select
                            id="obs-secondary-font"
                            className="form-select form-select-sm"
                            value={style.secondary_font}
                            onChange={(e) => patchStyle({ secondary_font: e.target.value })}
                          >
                            <option value="">Auto (Song / Baloo Thambi)</option>
                            {fontOptions.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="row g-2">
                        <div className="col-4">
                          <label htmlFor="obs-primary-size" className="form-label mb-0 gc-tabular">
                            Primary: {style.primary_font_size_px}px
                          </label>
                          <input
                            id="obs-primary-size"
                            type="range"
                            className="form-range"
                            min={16}
                            max={88}
                            value={style.primary_font_size_px}
                            onChange={(e) => patchStyle({ primary_font_size_px: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-4">
                          <label htmlFor="obs-secondary-size" className="form-label mb-0 gc-tabular">
                            Second: {style.secondary_font_size_px}px
                          </label>
                          <input
                            id="obs-secondary-size"
                            type="range"
                            className="form-range"
                            min={12}
                            max={64}
                            value={style.secondary_font_size_px}
                            onChange={(e) => patchStyle({ secondary_font_size_px: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-4">
                          <label htmlFor="obs-header-size" className="form-label mb-0 gc-tabular">
                            Badge: {style.header_font_size_px}px
                          </label>
                          <input
                            id="obs-header-size"
                            type="range"
                            className="form-range"
                            min={10}
                            max={42}
                            value={style.header_font_size_px}
                            onChange={(e) => patchStyle({ header_font_size_px: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="border-top pt-2 row g-2 align-items-center">
                        <div className="col-4">
                          <div className="form-check">
                            <input
                              id="obs-text-shadow"
                              className="form-check-input"
                              type="checkbox"
                              checked={style.text_shadow}
                              onChange={(e) => patchStyle({ text_shadow: e.target.checked })}
                            />
                            <label htmlFor="obs-text-shadow" className="form-check-label">
                              Drop Shadow
                            </label>
                          </div>
                        </div>
                        <div className="col-5">
                          <label htmlFor="obs-text-outline-px" className="form-label mb-0 gc-tabular">
                            Outline: {style.text_outline_px}px
                          </label>
                          <input
                            id="obs-text-outline-px"
                            type="range"
                            className="form-range"
                            min={0}
                            max={8}
                            step={0.5}
                            value={style.text_outline_px}
                            onChange={(e) => patchStyle({ text_outline_px: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-3">
                          <label htmlFor="obs-text-outline-color" className="form-label mb-0">
                            Stroke
                          </label>
                          <input
                            id="obs-text-outline-color"
                            type="color"
                            className="form-control form-control-color form-control-sm w-100"
                            value={style.text_outline_color}
                            onChange={(e) => patchStyle({ text_outline_color: e.target.value })}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 4: COLORS & GLASS */}
                  {tab === "colors" && (
                    <div className="d-flex flex-column gap-2">
                      <div className="row g-2">
                        <div className="col-4">
                          <label htmlFor="obs-bg-color" className="form-label mb-0">
                            Card Fill 1
                          </label>
                          <input
                            id="obs-bg-color"
                            type="color"
                            className="form-control form-control-color form-control-sm w-100"
                            value={style.bg_color}
                            onChange={(e) => patchStyle({ bg_color: e.target.value })}
                          />
                        </div>
                        <div className="col-4">
                          <label htmlFor="obs-bg-color-secondary" className="form-label mb-0">
                            Gradient 2
                          </label>
                          <input
                            id="obs-bg-color-secondary"
                            type="color"
                            className="form-control form-control-color form-control-sm w-100"
                            value={style.bg_color_secondary}
                            onChange={(e) => patchStyle({ bg_color_secondary: e.target.value })}
                          />
                        </div>
                        <div className="col-4">
                          <label htmlFor="obs-bg-opacity" className="form-label mb-0 gc-tabular">
                            Fill Opacity: {Math.round(style.bg_opacity * 100)}%
                          </label>
                          <input
                            id="obs-bg-opacity"
                            type="range"
                            className="form-range"
                            min={0}
                            max={1}
                            step={0.04}
                            value={style.bg_opacity}
                            onChange={(e) => patchStyle({ bg_opacity: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="row g-2">
                        <div className="col-6">
                          <label htmlFor="obs-backdrop-blur" className="form-label mb-0 gc-tabular">
                            Frosted Glass Blur: {style.backdrop_blur_px}px
                          </label>
                          <input
                            id="obs-backdrop-blur"
                            type="range"
                            className="form-range"
                            min={0}
                            max={40}
                            value={style.backdrop_blur_px}
                            onChange={(e) => patchStyle({ backdrop_blur_px: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-3">
                          <label htmlFor="obs-accent-color" className="form-label mb-0">
                            Accent
                          </label>
                          <input
                            id="obs-accent-color"
                            type="color"
                            className="form-control form-control-color form-control-sm w-100"
                            value={style.accent_color}
                            onChange={(e) => patchStyle({ accent_color: e.target.value })}
                          />
                        </div>
                        <div className="col-3">
                          <label htmlFor="obs-accent-width" className="form-label mb-0 gc-tabular">
                            Bar: {style.accent_width_px}px
                          </label>
                          <input
                            id="obs-accent-width"
                            type="range"
                            className="form-range"
                            min={0}
                            max={16}
                            value={style.accent_width_px}
                            onChange={(e) => patchStyle({ accent_width_px: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="row g-2 border-top pt-2">
                        <div className="col-4">
                          <label htmlFor="obs-border-color" className="form-label mb-0">
                            Border Color
                          </label>
                          <input
                            id="obs-border-color"
                            type="color"
                            className="form-control form-control-color form-control-sm w-100"
                            value={style.border_color}
                            onChange={(e) => patchStyle({ border_color: e.target.value })}
                          />
                        </div>
                        <div className="col-4">
                          <label htmlFor="obs-border-width" className="form-label mb-0 gc-tabular">
                            Width: {style.border_width_px}px
                          </label>
                          <input
                            id="obs-border-width"
                            type="range"
                            className="form-range"
                            min={0}
                            max={8}
                            value={style.border_width_px}
                            onChange={(e) => patchStyle({ border_width_px: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-4">
                          <label htmlFor="obs-border-opacity" className="form-label mb-0 gc-tabular">
                            Opacity: {Math.round(style.border_opacity * 100)}%
                          </label>
                          <input
                            id="obs-border-opacity"
                            type="range"
                            className="form-range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={style.border_opacity}
                            onChange={(e) => patchStyle({ border_opacity: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="row g-2 border-top pt-2">
                        <div className="col-4">
                          <label htmlFor="obs-header-bg-color" className="form-label mb-0">
                            Badge Fill
                          </label>
                          <input
                            id="obs-header-bg-color"
                            type="color"
                            className="form-control form-control-color form-control-sm w-100"
                            value={style.header_bg_color}
                            onChange={(e) => patchStyle({ header_bg_color: e.target.value })}
                          />
                        </div>
                        <div className="col-4">
                          <label htmlFor="obs-header-text-color" className="form-label mb-0">
                            Badge Text
                          </label>
                          <input
                            id="obs-header-text-color"
                            type="color"
                            className="form-control form-control-color form-control-sm w-100"
                            value={style.header_text_color}
                            onChange={(e) => patchStyle({ header_text_color: e.target.value })}
                          />
                        </div>
                        <div className="col-4">
                          <label htmlFor="obs-header-bg-opacity" className="form-label mb-0 gc-tabular">
                            Badge: {Math.round(style.header_bg_opacity * 100)}%
                          </label>
                          <input
                            id="obs-header-bg-opacity"
                            type="range"
                            className="form-range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={style.header_bg_opacity}
                            onChange={(e) => patchStyle({ header_bg_opacity: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="row g-2 border-top pt-2">
                        <div className="col-6">
                          <label htmlFor="obs-primary-color" className="form-label mb-0">
                            Primary Text Color
                          </label>
                          <input
                            id="obs-primary-color"
                            type="color"
                            className="form-control form-control-color form-control-sm w-100"
                            value={style.primary_color}
                            onChange={(e) => patchStyle({ primary_color: e.target.value })}
                          />
                        </div>
                        <div className="col-6">
                          <label htmlFor="obs-secondary-color" className="form-label mb-0">
                            Secondary Text Color
                          </label>
                          <input
                            id="obs-secondary-color"
                            type="color"
                            className="form-control form-control-color form-control-sm w-100"
                            value={style.secondary_color}
                            onChange={(e) => patchStyle({ secondary_color: e.target.value })}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 5: OBS WEBSOCKET & JSON */}
                  {tab === "ws_io" && (
                    <div className="d-flex flex-column gap-2">
                      <div className="form-check">
                        <input
                          id="obs-ws-enabled"
                          className="form-check-input"
                          type="checkbox"
                          checked={draft.obs_ws_enabled}
                          onChange={(e) => patchDraft({ obs_ws_enabled: e.target.checked })}
                        />
                        <label htmlFor="obs-ws-enabled" className="form-check-label fw-semibold">
                          Auto-switch OBS Scenes via obs-websocket v5
                        </label>
                      </div>

                      <div className="row g-2">
                        <div className="col-6">
                          <label htmlFor="obs-ws-url" className="form-label mb-1">
                            OBS WebSocket URL
                          </label>
                          <input
                            id="obs-ws-url"
                            type="text"
                            className="form-control form-control-sm"
                            value={draft.obs_ws_url}
                            onChange={(e) => patchDraft({ obs_ws_url: e.target.value })}
                            placeholder="ws://127.0.0.1:4455"
                          />
                        </div>
                        <div className="col-6">
                          <label htmlFor="obs-ws-password" className="form-label mb-1">
                            WebSocket Password
                          </label>
                          <input
                            id="obs-ws-password"
                            type="password"
                            className="form-control form-control-sm"
                            value={draft.obs_ws_password}
                            onChange={(e) => patchDraft({ obs_ws_password: e.target.value })}
                            placeholder="Optional password"
                          />
                        </div>
                      </div>

                      <div className="d-flex flex-column gap-1.5 border-top pt-2">
                        <div className="fw-semibold">Scene Switching &amp; Connection Test</div>
                        {(
                          [
                            ["scene_on_verse", "Verse Scene", "obs-scene-verse", "obs-test-verse"],
                            ["scene_on_lyrics", "Lyrics Scene", "obs-scene-lyrics", "obs-test-lyrics"],
                            ["scene_on_blank", "Blank Scene", "obs-scene-blank", "obs-test-blank"],
                          ] as const
                        ).map(([field, label, inputId, btnId]) => (
                          <div className="input-group input-group-sm" key={field}>
                            <label htmlFor={inputId} className="input-group-text" style={{ minWidth: 96 }}>
                              {label}
                            </label>
                            <input
                              id={inputId}
                              type="text"
                              className="form-control"
                              value={draft[field]}
                              onChange={(e) => patchDraft({ [field]: e.target.value })}
                              placeholder={`OBS ${label} name`}
                            />
                            <button
                              id={btnId}
                              type="button"
                              aria-label={`Test ${label}`}
                              className="btn btn-outline-primary"
                              disabled={testingScene !== null}
                              onClick={() => handleTestScene(draft[field])}
                            >
                              {testingScene === draft[field] && draft[field].trim() ? "Testing..." : "Test Scene"}
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="border-top pt-2 d-flex flex-column gap-2">
                        <div className="d-flex gap-2">
                          <button
                            id="obs-export-style-btn"
                            type="button"
                            aria-label="Export Current Style JSON"
                            className="btn btn-outline-primary btn-sm flex-grow-1"
                            onClick={() => {
                              const out = JSON.stringify(
                                {
                                  id: style.preset_id,
                                  name: style.preset_id,
                                  description: `${OBS_VARIANT_LABELS[style.variant]} · ${OBS_POSITION_LABELS[activePosition]}`,
                                  position: activePosition,
                                  style,
                                },
                                null,
                                2
                              );
                              setJsonText(out);
                              navigator.clipboard?.writeText(out);
                              setStatusMsg(`Copied current ${editProfile} OBS preset JSON.`);
                            }}
                          >
                            Export Preset JSON
                          </button>
                          <button
                            id="obs-export-all-btn"
                            type="button"
                            aria-label="Export Full OBS Config JSON"
                            className="btn btn-outline-secondary btn-sm flex-grow-1"
                            onClick={() => {
                              const out = JSON.stringify(
                                {
                                  position: draft.position,
                                  bg_mode: draft.bg_mode,
                                  show_secondary: draft.show_secondary,
                                  style: normalizeObsStyle(draft.style),
                                  song_separate: songSeparate,
                                  song_position: draft.song_position ?? draft.position,
                                  song_show_secondary: draft.song_show_secondary ?? draft.show_secondary,
                                  song_style: normalizeObsStyle(draft.song_style ?? DEFAULT_SONG_OBS_STYLE),
                                  custom_presets: draft.custom_presets ?? [],
                                },
                                null,
                                2
                              );
                              setJsonText(out);
                              navigator.clipboard?.writeText(out);
                              setStatusMsg("Copied OBS config & custom presets JSON.");
                            }}
                          >
                            Export All JSON
                          </button>
                        </div>
                        <textarea
                          id="obs-json-io"
                          aria-label="OBS Preset JSON Import Export"
                          className="form-control form-control-sm font-monospace"
                          rows={6}
                          placeholder="Paste ObsOverlayStyle, ObsPreset, array of presets, or ObsSettings JSON..."
                          value={jsonText}
                          onChange={(e) => setJsonText(e.target.value)}
                        />
                        <button
                          id="obs-import-json-btn"
                          type="button"
                          aria-label="Import OBS JSON"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            try {
                              const parsed = JSON.parse(jsonText);
                              if (Array.isArray(parsed)) {
                                const imported: ObsPreset[] = parsed
                                  .filter((item) => item && typeof item === "object" && item.style)
                                  .map((item, idx) => ({
                                    id: String(item.id || `imported_${Date.now()}_${idx}`),
                                    name: String(item.name || `Imported ${idx + 1}`),
                                    description: item.description ? String(item.description) : "",
                                    position: item.position ?? activePosition,
                                    style: normalizeObsStyle(item.style),
                                  }));
                                patchDraft({
                                  custom_presets: [...(draft.custom_presets ?? []), ...imported],
                                });
                                setStatusMsg(`Imported ${imported.length} custom preset(s).`);
                              } else if (parsed && typeof parsed === "object" && "style" in parsed) {
                                const nextStyle = normalizeObsStyle(parsed.style);
                                const nextPresets = Array.isArray(parsed.custom_presets)
                                  ? [
                                      ...(draft.custom_presets ?? []),
                                      ...parsed.custom_presets.map((p: Partial<ObsPreset>, idx: number) => ({
                                        id: String(p.id || `imported_${Date.now()}_${idx}`),
                                        name: String(p.name || `Imported ${idx + 1}`),
                                        description: p.description ? String(p.description) : "",
                                        position: p.position ?? activePosition,
                                        style: normalizeObsStyle(p.style),
                                      })),
                                    ]
                                  : draft.custom_presets;
                                if ("song_style" in parsed || "song_position" in parsed) {
                                  patchDraft({
                                    bg_mode: parsed.bg_mode ?? draft.bg_mode,
                                    position: parsed.position ?? draft.position,
                                    show_secondary:
                                      typeof parsed.show_secondary === "boolean"
                                        ? parsed.show_secondary
                                        : draft.show_secondary,
                                    style: nextStyle,
                                    song_separate:
                                      typeof parsed.song_separate === "boolean"
                                        ? parsed.song_separate
                                        : songSeparate,
                                    song_position: parsed.song_position ?? draft.song_position,
                                    song_show_secondary:
                                      typeof parsed.song_show_secondary === "boolean"
                                        ? parsed.song_show_secondary
                                        : draft.song_show_secondary,
                                    song_style: parsed.song_style
                                      ? normalizeObsStyle(parsed.song_style)
                                      : draft.song_style,
                                    custom_presets: nextPresets,
                                  });
                                } else {
                                  patchDraft({
                                    bg_mode: parsed.bg_mode ?? draft.bg_mode,
                                    ...(editProfile === "song"
                                      ? {
                                          song_separate: true,
                                          song_position: parsed.position ?? activePosition,
                                          song_show_secondary:
                                            typeof parsed.show_secondary === "boolean"
                                              ? parsed.show_secondary
                                              : activeShowSecondary,
                                          song_style: nextStyle,
                                        }
                                      : {
                                          position: parsed.position ?? draft.position,
                                          show_secondary:
                                            typeof parsed.show_secondary === "boolean"
                                              ? parsed.show_secondary
                                              : draft.show_secondary,
                                          style: nextStyle,
                                        }),
                                    custom_presets: nextPresets,
                                  });
                                }
                                setStatusMsg("Applied imported OBS preset/settings JSON.");
                              } else if (parsed && typeof parsed === "object") {
                                patchStyle(parsed as Partial<ObsOverlayStyle>);
                                setStatusMsg("Applied imported OBS style fields.");
                              } else {
                                setStatusMsg("Unrecognized JSON payload.");
                              }
                            } catch {
                              setStatusMsg("Invalid JSON syntax.");
                            }
                          }}
                        >
                          Import OBS JSON
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {statusMsg && (
                  <div className="mt-2 px-2 py-1 rounded bg-info-subtle text-info small" role="status">
                    {statusMsg}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="modal-footer py-2 d-flex justify-content-between">
            <button
              id="obs-studio-reset-btn"
              type="button"
              aria-label="Reset OBS Style to Sapphire Default"
              className="btn btn-outline-warning btn-sm"
              onClick={() => {
                const defaultPreset =
                  editProfile === "song"
                    ? findObsPreset("cinema_outline") ?? CURATED_OBS_PRESETS[0]
                    : CURATED_OBS_PRESETS[0];
                setDraft((prev) => applyObsPresetToProfile(prev, defaultPreset, editProfile));
                setStatusMsg(
                  editProfile === "song"
                    ? "Reset Song OBS style to Cinema Floating Subtitle."
                    : "Reset Bible Verse OBS style to Sapphire Broadcast Accent."
                );
              }}
            >
              Reset to Default
            </button>

            <div className="d-flex gap-2">
              <button
                id="obs-apply-live-btn"
                type="button"
                aria-label="Apply OBS Settings Live"
                className="btn btn-outline-primary btn-sm"
                disabled={saving}
                onClick={() => saveSettings(false)}
              >
                {saving ? "Syncing..." : "Apply Live"}
              </button>
              <button
                id="obs-studio-save-btn"
                type="button"
                aria-label="Save OBS Settings and Close"
                className="btn btn-primary btn-sm"
                disabled={saving}
                onClick={() => saveSettings(true)}
              >
                {saving ? "Saving..." : "Save & Close"}
              </button>
              <button
                id="obs-studio-close-btn"
                type="button"
                aria-label="Close OBS Overlay Studio"
                className="btn btn-secondary btn-sm"
                onClick={onClose}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
