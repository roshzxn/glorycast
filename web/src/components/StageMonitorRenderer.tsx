import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock, Minus, Plus, RotateCcw } from "lucide-react";
import { AutoFitText, resolvePresentationFont } from "./AutoFitText";
import { SlideCanvas } from "./SlideCanvas";
import { parseChordLines } from "../lib/chords";
import type { LiveSnapshot, StageMonitorSettings } from "../types";

export const DEFAULT_STAGE_MONITOR_SETTINGS: StageMonitorSettings = {
  show_time: false,
  show_header: false,
  show_up_next: false,
  show_secondary: true,
  show_chords: true,
  mirror_program: false,
  green_screen: false,
  bg_color: "#000000",
  primary_color: "#FFFFFF",
  secondary_color: "#FDE68A",
  primary_font: "",
  max_font_size: 160,
  padding_px: 36,
  text_align: "center",
  up_next_font_size: 36,
  up_next_color: "#CBD5E1",
  chord_font_size: 22,
};

export function normalizeStageMonitorSettings(
  raw?: Partial<StageMonitorSettings> | null,
  fallbackShowTime?: boolean,
  fallbackGreenScreen?: boolean
): StageMonitorSettings {
  const r = raw ?? {};
  const align =
    r.text_align === "left" || r.text_align === "right" || r.text_align === "center"
      ? r.text_align
      : DEFAULT_STAGE_MONITOR_SETTINGS.text_align;
  return {
    show_time:
      typeof r.show_time === "boolean"
        ? r.show_time
        : typeof fallbackShowTime === "boolean"
          ? fallbackShowTime
          : DEFAULT_STAGE_MONITOR_SETTINGS.show_time,
    show_header:
      typeof r.show_header === "boolean"
        ? r.show_header
        : DEFAULT_STAGE_MONITOR_SETTINGS.show_header,
    show_up_next:
      typeof r.show_up_next === "boolean"
        ? r.show_up_next
        : DEFAULT_STAGE_MONITOR_SETTINGS.show_up_next,
    show_secondary:
      typeof r.show_secondary === "boolean"
        ? r.show_secondary
        : DEFAULT_STAGE_MONITOR_SETTINGS.show_secondary,
    show_chords:
      typeof r.show_chords === "boolean"
        ? r.show_chords
        : DEFAULT_STAGE_MONITOR_SETTINGS.show_chords,
    mirror_program:
      typeof r.mirror_program === "boolean"
        ? r.mirror_program
        : DEFAULT_STAGE_MONITOR_SETTINGS.mirror_program,
    green_screen:
      typeof r.green_screen === "boolean"
        ? r.green_screen
        : typeof fallbackGreenScreen === "boolean"
          ? fallbackGreenScreen
          : DEFAULT_STAGE_MONITOR_SETTINGS.green_screen,
    bg_color:
      typeof r.bg_color === "string" && r.bg_color.trim()
        ? r.bg_color.trim()
        : DEFAULT_STAGE_MONITOR_SETTINGS.bg_color,
    primary_color:
      typeof r.primary_color === "string" && r.primary_color.trim()
        ? r.primary_color.trim()
        : DEFAULT_STAGE_MONITOR_SETTINGS.primary_color,
    secondary_color:
      typeof r.secondary_color === "string" && r.secondary_color.trim()
        ? r.secondary_color.trim()
        : DEFAULT_STAGE_MONITOR_SETTINGS.secondary_color,
    primary_font:
      typeof r.primary_font === "string"
        ? r.primary_font.trim()
        : DEFAULT_STAGE_MONITOR_SETTINGS.primary_font,
    max_font_size: Math.max(
      48,
      Math.min(240, Number(r.max_font_size) || DEFAULT_STAGE_MONITOR_SETTINGS.max_font_size)
    ),
    padding_px: Math.max(
      8,
      Math.min(120, Number(r.padding_px) || DEFAULT_STAGE_MONITOR_SETTINGS.padding_px)
    ),
    text_align: align,
    up_next_font_size: Math.max(
      16,
      Math.min(
        96,
        Number(r.up_next_font_size) || DEFAULT_STAGE_MONITOR_SETTINGS.up_next_font_size!
      )
    ),
    up_next_color:
      typeof r.up_next_color === "string" && r.up_next_color.trim()
        ? r.up_next_color.trim()
        : DEFAULT_STAGE_MONITOR_SETTINGS.up_next_color,
    chord_font_size: Math.max(
      12,
      Math.min(
        48,
        Number(r.chord_font_size) || DEFAULT_STAGE_MONITOR_SETTINGS.chord_font_size!
      )
    ),
  };
}

export function StageMonitorRenderer({
  snapshot,
  width,
  height,
  previewScale,
}: {
  snapshot: LiveSnapshot;
  width?: number;
  height?: number;
  previewScale?: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState({
    w: width ?? (typeof window !== "undefined" ? window.innerWidth : 1280),
    h: height ?? (typeof window !== "undefined" ? window.innerHeight : 720),
  });
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));

  const { presentation, stage } = snapshot;
  const cfg = normalizeStageMonitorSettings(
    stage.settings,
    stage.show_time,
    stage.green_screen
  );

  useEffect(() => {
    if (!cfg.show_time) return;
    setClock(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    const id = window.setInterval(
      () => setClock(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })),
      5000
    );
    return () => window.clearInterval(id);
  }, [cfg.show_time]);

  useEffect(() => {
    if (width !== undefined && height !== undefined) return;
    const el = hostRef.current;
    if (!el) return;
    const sync = () => {
      const cw = el.clientWidth || window.innerWidth || 1280;
      const ch = el.clientHeight || window.innerHeight || 720;
      setMeasured((prev) => (prev.w === cw && prev.h === ch ? prev : { w: cw, h: ch }));
    };
    sync();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", sync);
      return () => window.removeEventListener("resize", sync);
    }
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, height]);

  const [localShift, setLocalShift] = useState(0);
  const [nnsMode, setNnsMode] = useState(false);

  const safeW = Math.max(120, Math.floor(width ?? measured.w));
  const safeH = Math.max(80, Math.floor(height ?? measured.h));
  const scale = previewScale ?? Math.min(safeW / 1280, safeH / 720, 1.5);
  const pad = Math.max(6, Math.round(cfg.padding_px * Math.min(scale, 1.2)));

  const mode = presentation.mode;
  const isChroma = cfg.green_screen || stage.green_screen;
  const bgColor = isChroma ? "#00b140" : cfg.bg_color;

  let headerTitle = "";
  let currentPrimary = "";
  let currentSecondary = "";
  let nextPrimary = "";
  let modePrimaryFont = "";
  let modeSecondaryFont = "";
  let primaryRtl = false;
  let secondaryRtl = false;

  if (presentation.is_live && !presentation.theme_only && mode.type === "verse") {
    headerTitle = mode.ref_text;
    currentPrimary = mode.primary;
    currentSecondary = mode.secondary ?? "";
    nextPrimary = mode.primary_next ?? "";
    modePrimaryFont = mode.primary_font;
    modeSecondaryFont = mode.secondary_font ?? mode.primary_font;
    primaryRtl = mode.primary_rtl;
    secondaryRtl = mode.secondary_rtl;
  } else if (presentation.is_live && !presentation.theme_only && mode.type === "lyrics") {
    headerTitle = `${mode.title} (${mode.slide_idx + 1}/${mode.total_slides})`;
    currentPrimary = mode.primary;
    currentSecondary = mode.secondary ?? "";
    nextPrimary = mode.primary_next ?? "";
    modePrimaryFont = mode.primary_font;
    modeSecondaryFont = mode.secondary_font ?? mode.primary_font;
  } else if (presentation.is_live && mode.type === "logo") {
    headerTitle = "LOGO";
  } else if (presentation.is_live && mode.type === "media") {
    headerTitle = `MEDIA (${mode.kind.toUpperCase()})`;
  }

  const chordLines =
    cfg.show_chords && stage.live_chord_text
      ? parseChordLines(
          stage.live_chord_text,
          localShift,
          nnsMode ? stage.live_chord_key || "C" : undefined
        )
      : null;

  const hasSecondary = cfg.show_secondary && currentSecondary.trim().length > 0;
  const showHeaderStrip = (cfg.show_header && headerTitle.length > 0) || cfg.show_time;
  const showAlert = stage.alert_message.trim().length > 0;
  const showUpNextStrip = cfg.show_up_next && Boolean(currentPrimary || nextPrimary);

  const innerW = Math.max(80, safeW - pad * 2);
  const upNextFontPx = Math.max(
    10,
    Math.round((cfg.up_next_font_size ?? 36) * (previewScale ?? Math.min(scale, 1.25)))
  );
  const chordFontPx = Math.max(
    9,
    Math.round((cfg.chord_font_size ?? 22) * (previewScale ?? Math.min(scale, 1.2)))
  );
  const headerReserve = showHeaderStrip ? Math.max(24, Math.round(42 * scale)) : 0;
  const alertReserve = showAlert ? Math.max(28, Math.round(54 * scale)) : 0;
  const upNextReserve = showUpNextStrip
    ? Math.min(
        Math.round(safeH * 0.36),
        Math.max(40, Math.round(upNextFontPx * 2.75 + Math.max(18, Math.round(34 * scale))))
      )
    : 0;
  const gapsReserve =
    (showHeaderStrip ? 10 : 0) + (showAlert ? 10 : 0) + (showUpNextStrip ? 10 : 0);
  const availH = Math.max(
    48,
    safeH - pad * 2 - headerReserve - alertReserve - upNextReserve - gapsReserve
  );

  const textColW = chordLines ? Math.max(80, Math.floor(innerW * 0.54) - 12) : innerW;
  const primaryRatio = hasSecondary
    ? (() => {
        const pLen = Math.max(8, currentPrimary.length);
        const sLen = Math.max(8, currentSecondary.length);
        return Math.max(0.44, Math.min(0.68, pLen / (pLen + sLen)));
      })()
    : 1;
  const innerGap = hasSecondary ? Math.max(6, Math.round(14 * scale)) : 0;
  const primaryH = Math.max(30, Math.floor((availH - innerGap) * primaryRatio));
  const secondaryH = hasSecondary ? Math.max(24, availH - innerGap - primaryH) : 0;

  const pFontCss = resolvePresentationFont(cfg.primary_font, modePrimaryFont);
  const sFontCss = resolvePresentationFont("", modeSecondaryFont);
  const maxPrimaryPx = Math.max(18, Math.round(cfg.max_font_size * (previewScale ?? 1)));
  const maxSecondaryPx = Math.max(14, Math.round(maxPrimaryPx * 0.78));
  const minFitPx = previewScale ? Math.max(8, Math.round(18 * previewScale)) : 20;

  if (cfg.mirror_program) {
    const aspectW = Math.min(safeW, (safeH * 16) / 9);
    const aspectH = (aspectW * 9) / 16;
    return (
      <div
        ref={hostRef}
        style={{ width: width ?? "100%", height: height ?? "100%", backgroundColor: bgColor }}
        className="w-full h-full flex items-center justify-center overflow-hidden select-none"
      >
        <SlideCanvas
          presentation={presentation}
          width={Math.max(1, Math.floor(aspectW))}
          height={Math.max(1, Math.floor(aspectH))}
        />
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      style={{
        width: width ?? "100%",
        height: height ?? "100%",
        backgroundColor: bgColor,
        padding: pad,
      }}
      className="w-full h-full text-white flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Optional minimal top bar (only when Reference Title or Clock is explicitly enabled) */}
      {showHeaderStrip && (
        <div
          className="flex items-center justify-between gap-3 shrink-0"
          style={{ minHeight: headerReserve }}
        >
          <div
            className="font-bold truncate tamil-readable opacity-90"
            style={{
              fontSize: `${Math.max(11, Math.round(20 * scale))}px`,
              color: cfg.secondary_color,
            }}
          >
            {cfg.show_header ? headerTitle : ""}
          </div>
          {cfg.show_time && (
            <div
              className="font-mono flex items-center gap-1.5 opacity-85 shrink-0"
              style={{ fontSize: `${Math.max(11, Math.round(20 * scale))}px` }}
            >
              <Clock style={{ width: Math.max(11, Math.round(18 * scale)), height: Math.max(11, Math.round(18 * scale)) }} />
              {clock}
            </div>
          )}
        </div>
      )}

      {/* Stage Alert Banner (only when an alert message is active) */}
      {showAlert && (
        <div
          className="rounded-xl bg-amber-500 text-slate-950 font-bold flex items-center gap-2 shrink-0 shadow-lg"
          style={{
            padding: `${Math.max(4, Math.round(10 * scale))}px ${Math.max(8, Math.round(16 * scale))}px`,
            fontSize: `${Math.max(11, Math.round(20 * scale))}px`,
          }}
        >
          <AlertTriangle style={{ width: Math.max(12, Math.round(20 * scale)), height: Math.max(12, Math.round(20 * scale)) }} />
          <span className="truncate">{stage.alert_message}</span>
        </div>
      )}

      {/* Full-Canvas Text (+ optional transposed chords) */}
      <div
        className="flex-1 min-h-0 flex items-stretch"
        style={{ gap: chordLines ? `${Math.max(8, Math.round(20 * scale))}px` : 0 }}
      >
        <div
          className="flex flex-col justify-center overflow-hidden"
          style={{ width: textColW, height: availH, gap: `${innerGap}px` }}
        >
          {currentPrimary ? (
            <>
              <AutoFitText
                text={currentPrimary}
                fontFamilyCss={pFontCss}
                fontWeight={700}
                color={cfg.primary_color}
                maxFontPx={maxPrimaryPx}
                minFontPx={minFitPx}
                boxWidth={textColW}
                boxHeight={primaryH}
                verticalAlign="center"
                rtl={primaryRtl}
                paddingCss="0px"
                lineHeight="1.24"
                styleExtra={{ textAlign: cfg.text_align }}
              />
              {hasSecondary && (
                <AutoFitText
                  text={currentSecondary}
                  fontFamilyCss={sFontCss}
                  fontWeight={600}
                  color={cfg.secondary_color}
                  maxFontPx={maxSecondaryPx}
                  minFontPx={Math.max(8, minFitPx - 4)}
                  boxWidth={textColW}
                  boxHeight={secondaryH}
                  verticalAlign="center"
                  rtl={secondaryRtl}
                  paddingCss="0px"
                  lineHeight="1.28"
                  styleExtra={{ textAlign: cfg.text_align }}
                />
              )}
            </>
          ) : null}
        </div>

        {chordLines && (
          <div className="flex-1 rounded-xl bg-white/5 border border-white/10 p-3 flex flex-col min-h-0 overflow-hidden">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10 mb-2">
              <div className="font-bold truncate" style={{ fontSize: `${Math.max(10, Math.round(16 * scale))}px` }}>
                {stage.live_chord_title || "Chords"}{" "}
                {stage.live_chord_key ? `(${stage.live_chord_key})` : ""}
              </div>
              {!previewScale && (
                <div className="flex items-center gap-1 text-xs">
                  <button
                    onClick={() => setLocalShift((s) => s - 1)}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                    title="Transpose down"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-1.5 font-mono">
                    {localShift >= 0 ? `+${localShift}` : localShift}
                  </span>
                  <button
                    onClick={() => setLocalShift((s) => s + 1)}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                    title="Transpose up"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setLocalShift(0)}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                    title="Reset transpose"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setNnsMode((v) => !v)}
                    className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                      nnsMode ? "bg-sky-600 text-white" : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    NNS
                  </button>
                </div>
              )}
            </div>
            <div
              className="flex-1 overflow-y-auto space-y-1.5 font-mono leading-relaxed"
              style={{ fontSize: `${chordFontPx}px` }}
            >
              {chordLines.map((line, li) => (
                <div key={li} className="min-h-[1.2rem] flex flex-wrap items-baseline gap-x-1">
                  {line.map((tok, ti) => (
                    <span key={ti} className="inline-flex items-baseline">
                      {tok.chord && <span className="chord-chip">{tok.chord}</span>}
                      <span className="whitespace-pre-wrap text-slate-100">{tok.text}</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Optional Up Next Footer */}
      {showUpNextStrip && (
        <div
          className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 overflow-hidden shrink-0 flex flex-col justify-center"
          style={{ height: upNextReserve }}
        >
          <div
            className="uppercase tracking-wider text-emerald-400 font-bold mb-0.5"
            style={{ fontSize: `${Math.max(8, Math.round(13 * scale))}px` }}
          >
            Up Next
          </div>
          <div
            className="whitespace-pre-wrap tamil-readable leading-snug line-clamp-2"
            style={{
              fontSize: `${upNextFontPx}px`,
              color: cfg.up_next_color || "#CBD5E1",
              textAlign: cfg.text_align,
            }}
          >
            {nextPrimary || "(End of selection)"}
          </div>
        </div>
      )}
    </div>
  );
}
