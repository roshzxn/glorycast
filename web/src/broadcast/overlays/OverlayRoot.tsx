import { useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import "../styles/fonts.css";
import "../styles/overlays.css";
import { CustomFontStyles } from "../lib/CustomFontStyles";
import { useStudioSocket } from "../lib/useStudioSocket";
import { applyPresetToState } from "../shared/presets";
import type { StudioState } from "../shared/types";
import { OverlayStage, type OverlayLayerMode } from "./OverlayStage";

declare global {
  interface Window {
    __seekTo?: (tSec: number) => void;
    __renderReady?: boolean;
  }
}

export function OverlayRoot({ layerMode }: { layerMode: OverlayLayerMode }) {
  const { snapshot, serverOffsetMs } = useStudioSocket();

  const query = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      bg: params.get("bg") === "green" ? ("green" as const) : ("transparent" as const),
      preset: params.get("preset")?.trim() || "",
      renderMode: params.get("render") === "1",
      renderKind: (params.get("kind") || layerMode) as OverlayLayerMode,
    };
  }, [layerMode]);

  const [seekSec, setSeekSec] = useState<number | null>(() =>
    query.renderMode ? 0 : null
  );

  useEffect(() => {
    const bg = query.bg === "green" ? "#00b140" : "transparent";
    document.documentElement.style.background = bg;
    document.body.style.background = bg;
    return () => {
      document.documentElement.style.background = "";
      document.body.style.background = "";
    };
  }, [query.bg]);

  useEffect(() => {
    if (!query.renderMode) return;
    window.__seekTo = (tSec: number) => {
      flushSync(() => setSeekSec(tSec));
    };
    document.fonts.ready.then(() => {
      window.__renderReady = true;
    });
    return () => {
      delete window.__seekTo;
      delete window.__renderReady;
    };
  }, [query.renderMode]);

  const effectiveState: StudioState | null = useMemo(() => {
    if (!snapshot) return null;
    let base = snapshot.state;
    if (query.preset) {
      const found = (snapshot.presets ?? []).find((p) => p.id === query.preset);
      if (found) {
        base = applyPresetToState(base, found);
      }
    }
    if (query.renderMode) {
      const fixedBaseMs = 1_000_000;
      if (query.renderKind === "contact") {
        base = {
          ...base,
          contact: {
            ...base.contact,
            trigger: {
              triggerId: "render-contact",
              itemId: base.contact.activeItemId ?? base.contact.items[0]?.id ?? "",
              startedAtMs: fixedBaseMs,
              inDurationMs: base.contact.inDurationMs,
              holdDurationMs: base.contact.holdDurationMs,
              outDurationMs: base.contact.outDurationMs,
              action: "play",
            },
          },
        };
      } else if (query.renderKind === "lower-third") {
        base = {
          ...base,
          lowerThird: {
            ...base.lowerThird,
            visible: true,
            trigger: {
              id: "render-lt",
              itemId:
                base.lowerThird.activeItemId ?? base.lowerThird.items[0]?.id ?? "",
              startedAtMs: fixedBaseMs,
              action: "show",
              autoHideSec: base.lowerThird.autoHideSec || 7,
            },
          },
        };
      }
    }
    return base;
  }, [snapshot, query]);

  if (!effectiveState) {
    return <div style={{ width: "100vw", height: "100vh", background: "transparent" }} />;
  }

  const seekMs = seekSec !== null ? 1_000_000 + seekSec * 1000 : null;

  return (
    <div style={{ width: "100vw", height: "100vh", overflow: "hidden" }}>
      <CustomFontStyles fonts={effectiveState.customFonts ?? []} />
      <OverlayStage
        state={effectiveState}
        layerMode={query.renderMode ? query.renderKind : layerMode}
        serverOffsetMs={serverOffsetMs}
        seekMs={seekMs}
        backdrop={query.bg}
      />
    </div>
  );
}
