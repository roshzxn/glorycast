import { useEffect, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import { SlideCanvas } from "../components/SlideCanvas";
import { isMainProjectorActive } from "../lib/presenters";
import { useLiveSocket } from "../lib/ws";

export function ProjectorPage() {
  const { snapshot, connected, sendCommand } = useLiveSocket("projector");
  const wrapRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const ent of entries) {
        const { width, height } = ent.contentRect;
        if (width > 0 && height > 0) setBox({ w: width, h: height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  function requestFullscreen() {
    fetch("/api/windows/toggle-fullscreen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "projector" }),
    }).catch(() => {});
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        sendCommand({ action: "next_slide" });
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        sendCommand({ action: "prev_slide" });
      } else if (e.key === "b" || e.key === "B") {
        sendCommand({ action: "blank_toggle" });
      } else if (e.key === "t" || e.key === "T") {
        sendCommand({ action: "theme_only_toggle" });
      } else if (e.key === "F11") {
        e.preventDefault();
        requestFullscreen();
      } else if (e.key === "Escape") {
        sendCommand({ action: "close_presentation" });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sendCommand]);

  const mainActive = snapshot ? isMainProjectorActive(snapshot) : false;

  return (
    <div
      ref={wrapRef}
      onDoubleClick={requestFullscreen}
      className="w-screen h-screen bg-black flex items-center justify-center relative overflow-hidden group"
    >
      {snapshot ? (
        mainActive ? (
          <SlideCanvas
            presentation={snapshot.presentation}
            width={Math.max(1, Math.floor(box.w))}
            height={Math.max(1, Math.floor(box.h))}
          />
        ) : (
          <div className="w-full h-full bg-black" />
        )
      ) : (
        <div className="text-slate-500 text-sm">
          {connected ? "Waiting for state..." : "Connecting to GloryCast..."}
        </div>
      )}

      <button
        onClick={requestFullscreen}
        className="opacity-0 group-hover:opacity-100 transition-opacity fixed top-3 right-3 px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-700 text-slate-200 text-xs flex items-center gap-1.5 cursor-pointer"
      >
        <Maximize2 className="w-3.5 h-3.5" />
        Fullscreen
      </button>
    </div>
  );
}
