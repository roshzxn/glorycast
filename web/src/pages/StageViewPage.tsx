import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock, Minus, Plus, RotateCcw } from "lucide-react";
import { SlideCanvas } from "../components/SlideCanvas";
import { parseChordLines } from "../lib/chords";
import { useLiveSocket } from "../lib/ws";

export function StageViewPage() {
  const { snapshot, connected, sendCommand } = useLiveSocket("stageview");
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString());
  const [localShift, setLocalShift] = useState(0);
  const [nnsMode, setNnsMode] = useState(false);
  const [mirrorProgram, setMirrorProgram] = useState(false);
  const mirrorWrapRef = useRef<HTMLDivElement>(null);
  const [mirrorBox, setMirrorBox] = useState({ w: 960, h: 540 });

  useEffect(() => {
    if (!mirrorProgram) return;
    const el = mirrorWrapRef.current;
    if (!el) return;
    const update = () => {
      const cw = Math.max(0, el.clientWidth - 16);
      const ch = Math.max(0, el.clientHeight - 16);
      if (cw > 20 && ch > 20) {
        const w = Math.min(cw, (ch * 16) / 9);
        const h = (w * 9) / 16;
        setMirrorBox({ w: Math.floor(w), h: Math.floor(h) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mirrorProgram]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date().toLocaleTimeString()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!snapshot) {
    return (
      <div className="w-screen h-screen bg-slate-950 text-slate-400 flex items-center justify-center">
        {connected ? "Loading Stage View..." : "Connecting Stage View..."}
      </div>
    );
  }

  const { presentation, stage } = snapshot;
  const mode = presentation.mode;
  const isChroma = stage.green_screen;

  let headerTitle = "STANDBY";
  let currentPrimary = "";
  let currentSecondary = "";
  let nextPrimary = "";

  if (presentation.is_live && mode.type === "verse") {
    headerTitle = mode.ref_text;
    currentPrimary = mode.primary;
    currentSecondary = mode.secondary ?? "";
    nextPrimary = mode.primary_next ?? "";
  } else if (presentation.is_live && mode.type === "lyrics") {
    headerTitle = `${mode.title}  (${mode.slide_idx + 1}/${mode.total_slides})`;
    currentPrimary = mode.primary;
    currentSecondary = mode.secondary ?? "";
    nextPrimary = mode.primary_next ?? "";
  } else if (presentation.is_live && mode.type === "logo") {
    headerTitle = "LOGO / CHURCH BANNER";
  } else if (presentation.is_live && mode.type === "media") {
    headerTitle = `MEDIA (${mode.kind.toUpperCase()})`;
  }

  const chordLines = stage.live_chord_text
    ? parseChordLines(
        stage.live_chord_text,
        localShift,
        nnsMode ? stage.live_chord_key || "C" : undefined
      )
    : null;

  return (
    <div
      style={{ backgroundColor: isChroma ? "#00b140" : "#070b14" }}
      className="w-screen h-screen text-white flex flex-col p-5 gap-4 overflow-hidden select-none"
    >
      {/* Top Status & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 pb-3">
        <div>
          <div className="text-xs uppercase tracking-widest text-sky-400 font-semibold">
            GloryCast Monitor View
          </div>
          <div className="text-2xl font-bold tracking-tight tamil-readable">
            {headerTitle}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setMirrorProgram((v) => !v)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
              mirrorProgram
                ? "bg-sky-600 border-sky-400 text-white"
                : "bg-black/50 hover:bg-black/70 border-white/20 text-slate-200"
            }`}
          >
            {mirrorProgram ? "Mode: Live Program" : "Mode: Confidence"}
          </button>
          {stage.show_time && (
            <div className="px-3 py-1.5 rounded-lg bg-black/50 border border-white/15 font-mono text-xl flex items-center gap-2">
              <Clock className="w-5 h-5 text-sky-400" />
              {clock}
            </div>
          )}
          <button
            onClick={() =>
              sendCommand({
                action: "update_stage",
                green_screen: !stage.green_screen,
              })
            }
            className="px-3 py-1.5 rounded-lg bg-black/50 hover:bg-black/70 border border-white/20 text-xs font-medium text-slate-200 cursor-pointer"
          >
            {isChroma ? "Dark Bg" : "Chroma Green"}
          </button>
        </div>
      </div>

      {/* Live Operator Alert */}
      {stage.alert_message && (
        <div className="px-4 py-3 rounded-xl bg-amber-500 text-slate-950 font-bold text-xl flex items-center gap-3 shadow-lg animate-pulse">
          <AlertTriangle className="w-6 h-6 shrink-0" />
          <span>{stage.alert_message}</span>
        </div>
      )}

      {/* Main Content Grid */}
      {mirrorProgram ? (
        <div
          ref={mirrorWrapRef}
          className="flex-1 min-h-0 rounded-xl overflow-hidden border border-white/15 bg-black flex items-center justify-center p-2"
        >
          <SlideCanvas
            presentation={presentation}
            width={mirrorBox.w}
            height={mirrorBox.h}
          />
        </div>
      ) : (
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Current + Next Slide Column */}
        <div
          className={`${
            chordLines ? "lg:col-span-6" : "lg:col-span-12"
          } flex flex-col gap-4 min-h-0`}
        >
          <div className="flex-1 rounded-xl bg-black/45 border border-white/15 p-5 flex flex-col overflow-y-auto">
            {currentPrimary ? (
              <div className="my-auto space-y-4">
                <div
                  className="text-2xl xl:text-3xl font-semibold leading-snug whitespace-pre-wrap tamil-readable"
                  style={{
                    fontFamily:
                      mode.type === "verse" || mode.type === "lyrics"
                        ? `"${mode.primary_font}", "Baloo Thambi", sans-serif`
                        : undefined,
                  }}
                >
                  {currentPrimary}
                </div>
                {currentSecondary && (
                  <div className="text-xl md:text-2xl text-slate-300 leading-relaxed whitespace-pre-wrap border-t border-white/10 pt-3">
                    {currentSecondary}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center text-slate-500 text-xl">
                No active verse or lyrics slide
              </div>
            )}
          </div>

          {/* Next Slide Preview */}
          <div className="h-36 rounded-xl bg-black/35 border border-white/10 p-4 overflow-y-auto">
            <div className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold mb-1">
              Up Next
            </div>
            <div className="text-lg text-slate-300 whitespace-pre-wrap tamil-readable">
              {nextPrimary || "(End of selection)"}
            </div>
          </div>
        </div>

        {/* Live Transposed Chords Column (if available) */}
        {chordLines && (
          <div className="lg:col-span-6 rounded-xl bg-black/50 border border-white/15 p-5 flex flex-col min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10 mb-3">
              <div>
                <div className="text-xs text-sky-400 uppercase font-semibold">
                  Chord Chart
                </div>
                <div className="text-lg font-bold">
                  {stage.live_chord_title || "Live Chords"}{" "}
                  {stage.live_chord_key ? `(Key: ${stage.live_chord_key})` : ""}
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  onClick={() => setLocalShift((s) => s - 1)}
                  className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                  title="Transpose down"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 py-1 rounded bg-slate-900 font-mono">
                  {localShift >= 0 ? `+${localShift}` : localShift}
                </span>
                <button
                  onClick={() => setLocalShift((s) => s + 1)}
                  className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                  title="Transpose up"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setLocalShift(0)}
                  className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 cursor-pointer"
                  title="Reset transpose"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setNnsMode((v) => !v)}
                  className={`px-2.5 py-1.5 rounded font-semibold cursor-pointer ${
                    nnsMode ? "bg-sky-600 text-white" : "bg-slate-800 text-slate-300"
                  }`}
                >
                  NNS
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 font-mono text-lg leading-loose">
              {chordLines.map((line, li) => (
                <div key={li} className="min-h-[1.5rem] flex flex-wrap items-baseline gap-x-1">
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
      )}
    </div>
  );
}
