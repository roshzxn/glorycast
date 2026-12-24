import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Ghost,
  Lock,
  Maximize2,
  RotateCcw,
  Sliders,
  Unlock,
} from "lucide-react";
import { OverlayStage, type OverlayLayerMode } from "../overlays/OverlayStage";
import type { OverlaySourceId, StudioState } from "../shared/types";
import {
  STAGE_H,
  STAGE_W,
  computeCenterPatch,
  computeFitWidthPatch,
  computeMovePatch,
  computeResetTransformPatch,
  computeResizePatch,
  computeSnapMove,
  type HandleKind,
  type SnapGuide,
  type StageBox,
} from "./sceneGeometry";

export const SOURCE_LABELS: Record<OverlaySourceId, string> = {
  banner: "Full Banner",
  ticker: "Bottom Ticker",
  lowerThird: "Lower-Third / Name",
  contact: "Contact Card",
};

interface InteractiveObsStageProps {
  state: StudioState;
  layerMode: OverlayLayerMode;
  serverOffsetMs: number;
  backdrop: "transparent" | "green" | "checker" | "sanctuary" | "bright";
  selectedSource: OverlaySourceId | null;
  ghostSources: Record<OverlaySourceId, boolean>;
  showSafeGrid: boolean;
  onSelectSource: (id: OverlaySourceId | null) => void;
  onCommitPatch: (patch: Partial<StudioState>) => void | Promise<void>;
  onToggleLive: (id: OverlaySourceId) => void;
  onToggleGhost: (id: OverlaySourceId) => void;
  onToggleLock: (id: OverlaySourceId) => void;
  onMoveOrder: (id: OverlaySourceId, dir: "up" | "down") => void;
  onEditSourceTab: (id: OverlaySourceId) => void;
  onBoxesMeasured?: (boxes: Partial<Record<OverlaySourceId, StageBox>>) => void;
}

interface DragSession {
  mode: "move" | "resize";
  sourceId: OverlaySourceId;
  handle?: HandleKind;
  startPointer: { x: number; y: number };
  startBox: StageBox;
  startState: StudioState;
  otherBoxes: StageBox[];
  lastPatch: Partial<StudioState> | null;
}

interface ContextMenuState {
  sourceId: OverlaySourceId;
  xPct: number;
  yPct: number;
}

const HANDLES: { kind: HandleKind; fx: number; fy: number; cursor: string }[] = [
  { kind: "nw", fx: 0, fy: 0, cursor: "nwse-resize" },
  { kind: "n", fx: 0.5, fy: 0, cursor: "ns-resize" },
  { kind: "ne", fx: 1, fy: 0, cursor: "nesw-resize" },
  { kind: "e", fx: 1, fy: 0.5, cursor: "ew-resize" },
  { kind: "se", fx: 1, fy: 1, cursor: "nwse-resize" },
  { kind: "s", fx: 0.5, fy: 1, cursor: "ns-resize" },
  { kind: "sw", fx: 0, fy: 1, cursor: "nesw-resize" },
  { kind: "w", fx: 0, fy: 0.5, cursor: "ew-resize" },
];

export function InteractiveObsStage({
  state,
  layerMode,
  serverOffsetMs,
  backdrop,
  selectedSource,
  ghostSources,
  showSafeGrid,
  onSelectSource,
  onCommitPatch,
  onToggleLive,
  onToggleGhost,
  onToggleLock,
  onMoveOrder,
  onEditSourceTab,
  onBoxesMeasured,
}: InteractiveObsStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSession | null>(null);

  const [draftPatch, setDraftPatch] = useState<Partial<StudioState> | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [hoverSource, setHoverSource] = useState<OverlaySourceId | null>(null);
  const [boxes, setBoxes] = useState<Partial<Record<OverlaySourceId, StageBox>>>({});
  const [stageLayout, setStageLayout] = useState<{
    scale: number;
    left: number;
    top: number;
  }>({ scale: 0.4, left: 0, top: 0 });
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);

  const effectiveState = useMemo<StudioState>(() => {
    if (!draftPatch) return state;
    return {
      ...state,
      ...draftPatch,
    };
  }, [state, draftPatch]);

  const effectiveGhostSources = useMemo<Partial<Record<OverlaySourceId, boolean>>>(() => {
    return {
      banner: ghostSources.banner || selectedSource === "banner",
      ticker: ghostSources.ticker || selectedSource === "ticker",
      lowerThird: ghostSources.lowerThird || selectedSource === "lowerThird",
      contact: ghostSources.contact || selectedSource === "contact",
    };
  }, [ghostSources, selectedSource]);

  const order = effectiveState.scene?.order ?? ["banner", "ticker", "contact", "lowerThird"];
  const lockedMap = effectiveState.scene?.locked ?? {
    banner: false,
    ticker: false,
    lowerThird: false,
    contact: false,
  };

  const boxesRef = useRef<Partial<Record<OverlaySourceId, StageBox>>>({});
  const measureRafRef = useRef<number | null>(null);

  const measureBoxes = useCallback(() => {
    const container = containerRef.current;
    const stageEl = stageRef.current;
    if (!container || !stageEl) return;

    const cw = container.clientWidth || STAGE_W;
    const ch = container.clientHeight || STAGE_H;
    const scale = Math.min(cw / STAGE_W, ch / STAGE_H);
    const left = Math.max(0, (cw - STAGE_W * scale) / 2);
    const top = Math.max(0, (ch - STAGE_H * scale) / 2);

    setStageLayout((prev) =>
      Math.abs(prev.scale - scale) < 0.0001 &&
      Math.abs(prev.left - left) < 0.5 &&
      Math.abs(prev.top - top) < 0.5
        ? prev
        : { scale, left, top }
    );

    const stageRect = stageEl.getBoundingClientRect();
    if (stageRect.width < 10) return;
    const actualScale = stageRect.width / STAGE_W;

    const nextBoxes: Partial<Record<OverlaySourceId, StageBox>> = {};
    const ids: OverlaySourceId[] = ["banner", "ticker", "lowerThird", "contact"];
    for (const id of ids) {
      const el = stageEl.querySelector(`[data-obs-source="${id}"]`) as HTMLElement | null;
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue;
      nextBoxes[id] = {
        x: Math.round((r.left - stageRect.left) / actualScale),
        y: Math.round((r.top - stageRect.top) / actualScale),
        w: Math.round(r.width / actualScale),
        h: Math.round(r.height / actualScale),
      };
    }

    const prevBoxes = boxesRef.current;
    let changed = false;
    for (const id of ids) {
      const a = prevBoxes[id];
      const b = nextBoxes[id];
      if (!a && !b) continue;
      if (!a || !b || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h) {
        changed = true;
        break;
      }
    }
    if (changed) {
      boxesRef.current = nextBoxes;
      setBoxes(nextBoxes);
      onBoxesMeasured?.(nextBoxes);
    }
  }, [onBoxesMeasured]);

  const scheduleMeasure = useCallback(() => {
    if (measureRafRef.current !== null) return;
    measureRafRef.current = requestAnimationFrame(() => {
      measureRafRef.current = null;
      measureBoxes();
    });
  }, [measureBoxes]);

  useEffect(() => {
    measureBoxes();
    const raf = requestAnimationFrame(measureBoxes);
    const t = window.setTimeout(measureBoxes, 120);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [effectiveState, effectiveGhostSources, layerMode, measureBoxes]);

  useEffect(() => {
    const container = containerRef.current;
    const stageEl = stageRef.current;
    if (!container || !stageEl) return;

    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(container);
    const mo = new MutationObserver(scheduleMeasure);
    mo.observe(stageEl, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
      if (measureRafRef.current !== null) {
        cancelAnimationFrame(measureRafRef.current);
        measureRafRef.current = null;
      }
    };
  }, [scheduleMeasure]);

  const clientToStage = useCallback((clientX: number, clientY: number) => {
    const stageEl = stageRef.current;
    if (!stageEl) return { x: 0, y: 0 };
    const r = stageEl.getBoundingClientRect();
    const s = Math.max(0.05, r.width / STAGE_W);
    return {
      x: (clientX - r.left) / s,
      y: (clientY - r.top) / s,
    };
  }, []);

  const hitTestSource = useCallback(
    (pt: { x: number; y: number }): OverlaySourceId | null => {
      for (const id of order) {
        const b = boxes[id];
        if (!b) continue;
        if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
          return id;
        }
      }
      return null;
    },
    [order, boxes]
  );

  const hitTestHandle = useCallback(
    (pt: { x: number; y: number }, box: StageBox): HandleKind | null => {
      const hitPad = 14 / Math.max(0.18, stageLayout.scale);
      for (const h of HANDLES) {
        const hx = box.x + box.w * h.fx;
        const hy = box.y + box.h * h.fy;
        if (Math.abs(pt.x - hx) <= hitPad && Math.abs(pt.y - hy) <= hitPad) {
          return h.kind;
        }
      }
      return null;
    },
    [stageLayout.scale]
  );

  const finishDrag = useCallback(() => {
    const session = dragRef.current;
    if (!session) return;
    dragRef.current = null;
    setSnapGuides([]);
    const finalPatch = session.lastPatch;
    setDraftPatch(null);
    if (finalPatch) {
      void onCommitPatch(finalPatch);
    }
  }, [onCommitPatch]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const session = dragRef.current;
      if (!session) return;
      const pt = clientToStage(e.clientX, e.clientY);
      const rawDx = pt.x - session.startPointer.x;
      const rawDy = pt.y - session.startPointer.y;

      if (session.mode === "move") {
        const snapped = computeSnapMove(
          session.startBox,
          rawDx,
          rawDy,
          session.otherBoxes,
          e.altKey
        );
        setSnapGuides(snapped.guides);
        const patch = computeMovePatch(
          session.sourceId,
          session.startState,
          snapped.dx,
          snapped.dy
        );
        session.lastPatch = patch;
        setDraftPatch(patch);
      } else if (session.handle) {
        setSnapGuides([]);
        const patch = computeResizePatch(
          session.sourceId,
          session.handle,
          session.startBox,
          session.startState,
          rawDx,
          rawDy,
          e.shiftKey
        );
        session.lastPatch = patch;
        setDraftPatch(patch);
      }
    };

    const onPointerUp = () => {
      finishDrag();
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [clientToStage, finishDrag]);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [ctxMenu]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    setCtxMenu(null);
    containerRef.current?.focus({ preventScroll: true });

    const pt = clientToStage(e.clientX, e.clientY);

    // 1. Check handles of currently selected source first
    if (selectedSource && boxes[selectedSource] && !lockedMap[selectedSource]) {
      const selBox = boxes[selectedSource]!;
      const handle = hitTestHandle(pt, selBox);
      if (handle) {
        e.preventDefault();
        const otherBoxes = order
          .filter((id) => id !== selectedSource && boxes[id])
          .map((id) => boxes[id]!);
        dragRef.current = {
          mode: "resize",
          sourceId: selectedSource,
          handle,
          startPointer: pt,
          startBox: selBox,
          startState: effectiveState,
          otherBoxes,
          lastPatch: null,
        };
        return;
      }
    }

    // 2. Hit test sources top-to-bottom
    const hitId = hitTestSource(pt);
    if (!hitId) {
      onSelectSource(null);
      return;
    }

    onSelectSource(hitId);
    if (lockedMap[hitId]) return;

    const hitBox = boxes[hitId];
    if (!hitBox) return;
    e.preventDefault();
    const otherBoxes = order
      .filter((id) => id !== hitId && boxes[id])
      .map((id) => boxes[id]!);
    dragRef.current = {
      mode: "move",
      sourceId: hitId,
      startPointer: pt,
      startBox: hitBox,
      startState: effectiveState,
      otherBoxes,
      lastPatch: null,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) return;
    const pt = clientToStage(e.clientX, e.clientY);
    const hit = hitTestSource(pt);
    setHoverSource(hit);
  };

  const handleStageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const pt = clientToStage(e.clientX, e.clientY);
    const hit = hitTestSource(pt);
    if (hit) {
      onSelectSource(hit);
      onEditSourceTab(hit);
    }
  };

  const handleStageContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const pt = clientToStage(e.clientX, e.clientY);
    const hit = hitTestSource(pt) ?? selectedSource;
    if (!hit) {
      setCtxMenu(null);
      return;
    }
    onSelectSource(hit);
    const rect = container.getBoundingClientRect();
    const xPct = Math.min(72, Math.max(2, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.min(62, Math.max(4, ((e.clientY - rect.top) / rect.height) * 100));
    setCtxMenu({ sourceId: hit, xPct, yPct });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;

    if (e.key === "Escape") {
      onSelectSource(null);
      setCtxMenu(null);
      return;
    }
    if (!selectedSource) return;

    if (e.key === "l" || e.key === "L") {
      e.preventDefault();
      onToggleLock(selectedSource);
      return;
    }
    if (e.key === "h" || e.key === "H") {
      e.preventDefault();
      onToggleLive(selectedSource);
      return;
    }

    if (lockedMap[selectedSource]) return;
    const step = e.shiftKey ? 10 : 1;
    let dx = 0;
    let dy = 0;
    if (e.key === "ArrowLeft") dx = -step;
    else if (e.key === "ArrowRight") dx = step;
    else if (e.key === "ArrowUp") dy = -step;
    else if (e.key === "ArrowDown") dy = step;
    else return;

    e.preventDefault();
    void onCommitPatch(computeMovePatch(selectedSource, effectiveState, dx, dy));
  };

  const invScale = 1 / Math.max(0.18, stageLayout.scale);
  const strokePx = 2 * invScale;
  const handleSize = 10 * invScale;
  const selectedBox = selectedSource ? boxes[selectedSource] : undefined;
  const selectedLocked = selectedSource ? lockedMap[selectedSource] : false;

  const isSourceLive = (id: OverlaySourceId): boolean => {
    if (id === "banner") return Boolean(effectiveState.banner?.visible);
    if (id === "ticker") return effectiveState.ticker.visible;
    if (id === "lowerThird") return effectiveState.lowerThird.visible;
    return Boolean(effectiveState.contact.trigger);
  };

  const getScaleLabel = (id: OverlaySourceId): string => {
    const sc =
      id === "banner"
        ? (effectiveState.banner?.scale ?? 1)
        : id === "ticker"
          ? (effectiveState.ticker.scale ?? 1)
          : id === "lowerThird"
            ? effectiveState.lowerThird.scale
            : effectiveState.contact.scale;
    return `${Math.round(sc * 100)}%`;
  };

  return (
    <div
      ref={containerRef}
      className="stage-preview-box obs-interactive-stage"
      tabIndex={0}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerLeave={() => setHoverSource(null)}
      onDoubleClick={handleStageDoubleClick}
      onContextMenu={handleStageContextMenu}
      onKeyDown={handleKeyDown}
    >
      <OverlayStage
        state={effectiveState}
        layerMode={layerMode}
        serverOffsetMs={serverOffsetMs}
        backdrop={backdrop}
        ghostSources={effectiveGhostSources}
        disableTransitions={Boolean(draftPatch)}
        stageRef={stageRef}
      />

      {/* Interactive OBS 1920x1080 Overlay Chrome */}
      <div
        style={{
          position: "absolute",
          left: `${stageLayout.left}px`,
          top: `${stageLayout.top}px`,
          width: `${STAGE_W}px`,
          height: `${STAGE_H}px`,
          transform: `scale(${stageLayout.scale})`,
          transformOrigin: "top left",
          pointerEvents: "none",
          zIndex: 100,
        }}
      >
        {/* Safe Area & Center Crosshair Grid */}
        {showSafeGrid && (
          <svg
            width={STAGE_W}
            height={STAGE_H}
            viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
            style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
          >
            {/* Action Safe 93% */}
            <rect
              x={67}
              y={38}
              width={STAGE_W - 134}
              height={STAGE_H - 76}
              fill="none"
              stroke="rgba(56, 189, 248, 0.36)"
              strokeWidth={1.5 * invScale}
              strokeDasharray={`${8 * invScale} ${6 * invScale}`}
            />
            {/* Title Safe 90% */}
            <rect
              x={96}
              y={54}
              width={STAGE_W - 192}
              height={STAGE_H - 108}
              fill="none"
              stroke="rgba(245, 158, 11, 0.34)"
              strokeWidth={1.5 * invScale}
              strokeDasharray={`${6 * invScale} ${6 * invScale}`}
            />
            {/* Center Crosshairs */}
            <line
              x1={STAGE_W / 2}
              y1={0}
              x2={STAGE_W / 2}
              y2={STAGE_H}
              stroke="rgba(248, 250, 252, 0.22)"
              strokeWidth={1 * invScale}
            />
            <line
              x1={0}
              y1={STAGE_H / 2}
              x2={STAGE_W}
              y2={STAGE_H / 2}
              stroke="rgba(248, 250, 252, 0.22)"
              strokeWidth={1 * invScale}
            />
          </svg>
        )}

        {/* Smart Snap Guides */}
        {snapGuides.map((g, i) => (
          <div
            key={`${g.axis}-${g.pos}-${i}`}
            style={{
              position: "absolute",
              left: g.axis === "x" ? `${g.pos}px` : 0,
              top: g.axis === "y" ? `${g.pos}px` : 0,
              width: g.axis === "x" ? `${Math.max(1.5, 1.5 * invScale)}px` : "100%",
              height: g.axis === "y" ? `${Math.max(1.5, 1.5 * invScale)}px` : "100%",
              backgroundColor:
                g.kind === "center"
                  ? "#ec4899"
                  : g.kind === "source"
                    ? "#22d3ee"
                    : "#38bdf8",
              boxShadow: "0 0 8px rgba(56, 189, 248, 0.7)",
            }}
          />
        ))}

        {/* Hover outline for unselected source */}
        {hoverSource && hoverSource !== selectedSource && boxes[hoverSource] && (
          <div
            style={{
              position: "absolute",
              left: `${boxes[hoverSource]!.x}px`,
              top: `${boxes[hoverSource]!.y}px`,
              width: `${boxes[hoverSource]!.w}px`,
              height: `${boxes[hoverSource]!.h}px`,
              border: `${1.5 * invScale}px dashed rgba(56, 189, 248, 0.8)`,
              borderRadius: `${3 * invScale}px`,
            }}
          />
        )}

        {/* OBS Selected Source Bounding Box + 8 Handles */}
        {selectedSource && selectedBox && (
          <div
            style={{
              position: "absolute",
              left: `${selectedBox.x}px`,
              top: `${selectedBox.y}px`,
              width: `${selectedBox.w}px`,
              height: `${selectedBox.h}px`,
              border: `${strokePx}px solid ${selectedLocked ? "#f59e0b" : "#ff2d55"}`,
              boxShadow: selectedLocked
                ? "0 0 0 1px rgba(0,0,0,0.6)"
                : "0 0 0 1px rgba(0,0,0,0.65), 0 0 18px rgba(255,45,85,0.28)",
              pointerEvents: "none",
            }}
          >
            {/* Source Tag Pill */}
            <div
              style={{
                position: "absolute",
                left: 0,
                top: selectedBox.y < 36 ? "100%" : `${-24 * invScale}px`,
                marginTop: selectedBox.y < 36 ? `${4 * invScale}px` : 0,
                background: selectedLocked ? "#d97706" : "#e11d48",
                color: "#ffffff",
                fontSize: `${11 * invScale}px`,
                fontWeight: 700,
                padding: `${2 * invScale}px ${7 * invScale}px`,
                borderRadius: `${4 * invScale}px`,
                whiteSpace: "nowrap",
                display: "flex",
                alignItems: "center",
                gap: `${5 * invScale}px`,
                boxShadow: "0 2px 8px rgba(0,0,0,0.5)",
              }}
            >
              <span>{SOURCE_LABELS[selectedSource]}</span>
              <span style={{ opacity: 0.85 }}>{getScaleLabel(selectedSource)}</span>
              {!isSourceLive(selectedSource) && (
                <span
                  style={{
                    background: "rgba(15, 23, 42, 0.75)",
                    padding: `${1 * invScale}px ${4 * invScale}px`,
                    borderRadius: `${3 * invScale}px`,
                    fontSize: `${9.5 * invScale}px`,
                  }}
                >
                  OFF-AIR GHOST
                </span>
              )}
              {selectedLocked && (
                <span
                  style={{
                    background: "rgba(15, 23, 42, 0.75)",
                    padding: `${1 * invScale}px ${4 * invScale}px`,
                    borderRadius: `${3 * invScale}px`,
                    fontSize: `${9.5 * invScale}px`,
                  }}
                >
                  LOCKED
                </span>
              )}
            </div>

            {/* Live Size/Pos Readout while dragging/resizing */}
            {draftPatch && (
              <div
                style={{
                  position: "absolute",
                  right: 0,
                  top: selectedBox.y < 36 ? "100%" : `${-24 * invScale}px`,
                  marginTop: selectedBox.y < 36 ? `${4 * invScale}px` : 0,
                  background: "rgba(9, 14, 26, 0.92)",
                  color: "#7dd3fc",
                  border: `${1 * invScale}px solid rgba(56, 189, 248, 0.5)`,
                  fontSize: `${10.5 * invScale}px`,
                  fontFamily: "ui-monospace, monospace",
                  padding: `${2 * invScale}px ${7 * invScale}px`,
                  borderRadius: `${4 * invScale}px`,
                  whiteSpace: "nowrap",
                }}
              >
                X:{selectedBox.x} Y:{selectedBox.y} • {selectedBox.w}×{selectedBox.h}
              </div>
            )}

            {/* 8 Resize Handles */}
            {!selectedLocked &&
              HANDLES.map((h) => (
                <div
                  key={h.kind}
                  style={{
                    position: "absolute",
                    left: `${h.fx * 100}%`,
                    top: `${h.fy * 100}%`,
                    width: `${handleSize}px`,
                    height: `${handleSize}px`,
                    marginLeft: `${-handleSize / 2}px`,
                    marginTop: `${-handleSize / 2}px`,
                    background: "#ffffff",
                    border: `${strokePx}px solid #e11d48`,
                    borderRadius: `${2 * invScale}px`,
                    boxShadow: "0 1px 4px rgba(0,0,0,0.65)",
                    pointerEvents: "auto",
                    cursor: h.cursor,
                  }}
                />
              ))}
          </div>
        )}
      </div>

      {/* Right-click OBS Context Menu */}
      {ctxMenu && (
        <div
          className="obs-context-menu"
          style={{ left: `${ctxMenu.xPct}%`, top: `${ctxMenu.yPct}%` }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="obs-context-header">{SOURCE_LABELS[ctxMenu.sourceId]}</div>

          {boxes[ctxMenu.sourceId] && !lockedMap[ctxMenu.sourceId] && (
            <>
              <button
                type="button"
                className="obs-context-item"
                onClick={() => {
                  void onCommitPatch(
                    computeCenterPatch(
                      ctxMenu.sourceId,
                      boxes[ctxMenu.sourceId]!,
                      effectiveState,
                      "h"
                    )
                  );
                  setCtxMenu(null);
                }}
              >
                <AlignCenterHorizontal size={13} /> Center Horizontally
              </button>
              <button
                type="button"
                className="obs-context-item"
                onClick={() => {
                  void onCommitPatch(
                    computeCenterPatch(
                      ctxMenu.sourceId,
                      boxes[ctxMenu.sourceId]!,
                      effectiveState,
                      "v"
                    )
                  );
                  setCtxMenu(null);
                }}
              >
                <AlignCenterVertical size={13} /> Center Vertically
              </button>
              <button
                type="button"
                className="obs-context-item"
                onClick={() => {
                  void onCommitPatch(
                    computeFitWidthPatch(
                      ctxMenu.sourceId,
                      boxes[ctxMenu.sourceId]!,
                      effectiveState
                    )
                  );
                  setCtxMenu(null);
                }}
              >
                <Maximize2 size={13} /> Fit to Width
              </button>
              <button
                type="button"
                className="obs-context-item"
                onClick={() => {
                  void onCommitPatch(
                    computeResetTransformPatch(ctxMenu.sourceId, effectiveState)
                  );
                  setCtxMenu(null);
                }}
              >
                <RotateCcw size={13} /> Reset Transform
              </button>
              <div className="obs-context-sep" />
            </>
          )}

          <button
            type="button"
            className="obs-context-item"
            onClick={() => {
              onMoveOrder(ctxMenu.sourceId, "up");
              setCtxMenu(null);
            }}
          >
            <ArrowUp size={13} /> Bring Forward
          </button>
          <button
            type="button"
            className="obs-context-item"
            onClick={() => {
              onMoveOrder(ctxMenu.sourceId, "down");
              setCtxMenu(null);
            }}
          >
            <ArrowDown size={13} /> Send Backward
          </button>
          <div className="obs-context-sep" />

          <button
            type="button"
            className="obs-context-item"
            onClick={() => {
              onToggleLock(ctxMenu.sourceId);
              setCtxMenu(null);
            }}
          >
            {lockedMap[ctxMenu.sourceId] ? <Unlock size={13} /> : <Lock size={13} />}
            {lockedMap[ctxMenu.sourceId] ? "Unlock Source" : "Lock Position"}
          </button>
          <button
            type="button"
            className="obs-context-item"
            onClick={() => {
              onToggleLive(ctxMenu.sourceId);
              setCtxMenu(null);
            }}
          >
            {isSourceLive(ctxMenu.sourceId) ? <EyeOff size={13} /> : <Eye size={13} />}
            {isSourceLive(ctxMenu.sourceId) ? "Hide from Air" : "Show ON AIR"}
          </button>
          {!isSourceLive(ctxMenu.sourceId) && (
            <button
              type="button"
              className="obs-context-item"
              onClick={() => {
                onToggleGhost(ctxMenu.sourceId);
                setCtxMenu(null);
              }}
            >
              <Ghost size={13} /> Toggle Design Ghost
            </button>
          )}
          <div className="obs-context-sep" />
          <button
            type="button"
            className="obs-context-item"
            onClick={() => {
              onEditSourceTab(ctxMenu.sourceId);
              setCtxMenu(null);
            }}
          >
            <Sliders size={13} /> Edit Style & Content
          </button>
        </div>
      )}
    </div>
  );
}
