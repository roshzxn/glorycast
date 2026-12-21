import { Maximize2 } from "lucide-react";
import { StageMonitorRenderer } from "../components/StageMonitorRenderer";
import { isStageMonitorActive } from "../lib/presenters";
import { useLiveSocket } from "../lib/ws";

export function StageViewPage() {
  const { snapshot, connected, sendCommand } = useLiveSocket("stageview");

  if (!snapshot) {
    return (
      <div className="w-screen h-screen bg-black text-slate-400 flex items-center justify-center">
        {connected ? "Loading Stage Monitor..." : "Connecting Stage Monitor..."}
      </div>
    );
  }

  function requestFullscreen() {
    fetch("/api/windows/toggle-fullscreen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "stageview" }),
    }).catch(() => {});
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  const showTime = Boolean(snapshot.stage.settings?.show_time ?? snapshot.stage.show_time);
  const isChroma = Boolean(
    snapshot.stage.settings?.green_screen ?? snapshot.stage.green_screen
  );

  const effectiveSnapshot = isStageMonitorActive(snapshot)
    ? snapshot
    : {
        ...snapshot,
        presentation: {
          ...snapshot.presentation,
          is_live: false,
          theme_only: true,
        },
      };

  return (
    <div
      onDoubleClick={requestFullscreen}
      className="w-screen h-screen overflow-hidden relative group bg-black"
    >
      <StageMonitorRenderer snapshot={effectiveSnapshot} />

      {/* Subtle hover-only controls (hidden during live worship) */}
      <div className="opacity-0 group-hover:opacity-100 transition-opacity fixed top-3 right-3 flex items-center gap-1.5 z-20">
        <button
          type="button"
          onClick={() => sendCommand({ action: "update_stage", show_time: !showTime })}
          className="px-2.5 py-1 rounded bg-black/75 border border-white/20 text-slate-200 text-xs cursor-pointer"
        >
          {showTime ? "Hide Time" : "Show Time"}
        </button>
        <button
          type="button"
          onClick={() => sendCommand({ action: "update_stage", green_screen: !isChroma })}
          className="px-2.5 py-1 rounded bg-black/75 border border-white/20 text-slate-200 text-xs cursor-pointer"
        >
          {isChroma ? "Clean Dark" : "Chroma Green"}
        </button>
        <button
          type="button"
          onClick={requestFullscreen}
          className="px-2.5 py-1 rounded bg-black/75 border border-white/20 text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
        >
          <Maximize2 className="w-3 h-3" />
          Fullscreen
        </button>
      </div>
    </div>
  );
}
