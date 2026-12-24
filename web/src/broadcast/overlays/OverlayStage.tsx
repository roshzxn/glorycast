import React, { useEffect, useRef, useState } from "react";
import { resolveBroadcastAssetUrl } from "../lib/api";
import { computeContactFrame, computeLowerThirdFrame, computeMasterLayoutOffsets } from "../shared/timelines";
import type { OverlaySourceId, StudioState } from "../shared/types";
import { BannerOverlay } from "./BannerOverlay";
import { BottomTicker } from "./BottomTicker";
import { ContactOverlay } from "./ContactOverlay";
import { LowerThird } from "./LowerThird";

const BASE_W = 1920;
const BASE_H = 1080;

export type OverlayLayerMode = "master" | "ticker" | "lower-third" | "contact" | "banner";

export interface OverlayStageProps {
  state: StudioState;
  layerMode: OverlayLayerMode;
  serverOffsetMs: number;
  seekMs?: number | null;
  backdrop?: "transparent" | "green" | "checker" | "sanctuary" | "bright";
  ghostSources?: Partial<Record<OverlaySourceId, boolean>>;
  disableTransitions?: boolean;
  stageRef?: React.RefObject<HTMLDivElement | null>;
}

export function OverlayStage({
  state,
  layerMode,
  serverOffsetMs,
  seekMs = null,
  backdrop = "transparent",
  ghostSources,
  disableTransitions = false,
  stageRef,
}: OverlayStageProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({
    w: typeof window !== "undefined" ? window.innerWidth : BASE_W,
    h: typeof window !== "undefined" ? window.innerHeight : BASE_H,
  });

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const sync = () => {
      const w = el.clientWidth || BASE_W;
      const h = el.clientHeight || BASE_H;
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = Math.min(size.w / BASE_W, size.h / BASE_H);
  const offsets = computeMasterLayoutOffsets(state.ticker);
  const useMasterOffsets = layerMode === "master";
  const bottomClearance = useMasterOffsets ? offsets.bottomClearancePx : 42;
  const defaultLogoUrl = resolveBroadcastAssetUrl(
    state.logos[0]?.url ?? "/assets/berachah-logo.png"
  );

  const order = state.scene?.order ?? ["banner", "ticker", "contact", "lowerThird"];
  const zIndexFor = (id: OverlaySourceId): number => {
    const idx = order.indexOf(id);
    return idx === -1 ? 10 : (order.length - idx) * 10;
  };

  const nowMs = seekMs !== null ? seekMs : Date.now() + serverOffsetMs;
  const ltLiveVisible = computeLowerThirdFrame(state.lowerThird, nowMs).visible;
  const contactLiveVisible = computeContactFrame(state.contact.trigger, nowMs).visible;
  const tickerLiveVisible =
    state.ticker.visible &&
    state.ticker.items.some((i) => i.enabled && i.text.trim().length > 0);
  const bannerLiveVisible = Boolean(state.banner?.visible && state.banner.items.length > 0);

  const backdropStyle: React.CSSProperties =
    backdrop === "green"
      ? { backgroundColor: "#00b140" }
      : backdrop === "checker"
        ? {
            backgroundColor: "#111827",
            backgroundImage:
              "linear-gradient(45deg, #1f2937 25%, transparent 25%), linear-gradient(-45deg, #1f2937 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1f2937 75%), linear-gradient(-45deg, transparent 75%, #1f2937 75%)",
            backgroundSize: "24px 24px",
            backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0",
          }
        : backdrop === "sanctuary"
          ? {
              background:
                "radial-gradient(circle at 50% 28%, #1e293b 0%, #090d16 62%, #04060b 100%)",
            }
          : backdrop === "bright"
            ? {
                background:
                  "linear-gradient(135deg, #cbd5e1 0%, #94a3b8 50%, #e2e8f0 100%)",
              }
            : { background: "transparent" };

  return (
    <div ref={hostRef} className="obs-canvas-root" style={backdropStyle}>
      <div
        ref={stageRef}
        className="obs-stage-1080"
        style={{
          transform: `scale(${scale})`,
          left: `${Math.max(0, (size.w - BASE_W * scale) / 2)}px`,
          top: `${Math.max(0, (size.h - BASE_H * scale) / 2)}px`,
        }}
      >
        {(layerMode === "master" || layerMode === "lower-third") && (
          <LowerThird
            config={state.lowerThird}
            theme={state.theme}
            logos={state.logos}
            bottomOffsetPx={bottomClearance}
            sideMarginPx={offsets.sideMarginPx}
            serverOffsetMs={serverOffsetMs}
            seekMs={seekMs}
            zIndex={zIndexFor("lowerThird")}
            forcePreview={Boolean(ghostSources?.lowerThird)}
            isGhost={Boolean(ghostSources?.lowerThird) && !ltLiveVisible}
            disableTransition={disableTransitions}
          />
        )}

        {(layerMode === "master" || layerMode === "contact") && (
          <ContactOverlay
            config={state.contact}
            theme={state.theme}
            logos={state.logos}
            bottomOffsetPx={bottomClearance}
            topOffsetPx={offsets.topClearancePx}
            sideMarginPx={offsets.sideMarginPx}
            serverOffsetMs={serverOffsetMs}
            seekMs={seekMs}
            zIndex={zIndexFor("contact")}
            forcePreview={Boolean(ghostSources?.contact)}
            isGhost={Boolean(ghostSources?.contact) && !contactLiveVisible}
            disableTransition={disableTransitions}
          />
        )}

        {(layerMode === "master" || layerMode === "ticker") && (
          <BottomTicker
            ticker={state.ticker}
            theme={state.theme}
            logoUrl={defaultLogoUrl}
            seekMs={seekMs !== null ? seekMs - 1_000_000 : null}
            zIndex={zIndexFor("ticker")}
            forcePreview={Boolean(ghostSources?.ticker)}
            isGhost={Boolean(ghostSources?.ticker) && !tickerLiveVisible}
            disableTransition={disableTransitions}
          />
        )}

        {(layerMode === "master" || layerMode === "banner") && (
          <BannerOverlay
            banner={state.banner}
            theme={state.theme}
            logos={state.logos}
            zIndex={zIndexFor("banner")}
            forcePreview={Boolean(ghostSources?.banner)}
            isGhost={Boolean(ghostSources?.banner) && !bannerLiveVisible}
            disableTransition={disableTransitions}
          />
        )}
      </div>
    </div>
  );
}
