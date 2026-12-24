import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Ghost,
  Grid,
  LayoutTemplate,
  Lock,
  Maximize2,
  PhoneCall,
  RotateCcw,
  Sliders,
  Type,
  Unlock,
  UserCheck,
} from "lucide-react";
import type { OverlaySourceId, StudioState } from "../shared/types";
import { SOURCE_LABELS } from "./InteractiveObsStage";
import {
  computeCenterPatch,
  computeFitWidthPatch,
  computeResetTransformPatch,
  type StageBox,
} from "./sceneGeometry";

interface ObsSourcesDockProps {
  state: StudioState;
  selectedSource: OverlaySourceId | null;
  ghostSources: Record<OverlaySourceId, boolean>;
  showSafeGrid: boolean;
  measuredBoxes: Partial<Record<OverlaySourceId, StageBox>>;
  onSelectSource: (id: OverlaySourceId | null) => void;
  onToggleSafeGrid: () => void;
  onCommitPatch: (patch: Partial<StudioState>) => void | Promise<void>;
  onToggleLive: (id: OverlaySourceId) => void;
  onToggleGhost: (id: OverlaySourceId) => void;
  onToggleLock: (id: OverlaySourceId) => void;
  onMoveOrder: (id: OverlaySourceId, dir: "up" | "down") => void;
  onEditSourceTab: (id: OverlaySourceId) => void;
}

function sourceIcon(id: OverlaySourceId) {
  if (id === "banner") return <LayoutTemplate size={14} />;
  if (id === "ticker") return <Type size={14} />;
  if (id === "lowerThird") return <UserCheck size={14} />;
  return <PhoneCall size={14} />;
}

function sourceSubtitle(id: OverlaySourceId, state: StudioState): string {
  if (id === "banner") {
    const active =
      state.banner?.items.find((i) => i.id === state.banner?.activeItemId) ??
      state.banner?.items[0];
    return active
      ? `${active.leftTitle} • ${active.rightSubtext || active.rightHeading}`
      : "Full-width center-logo banner";
  }
  if (id === "ticker") {
    const enabledCount = state.ticker.items.filter((i) => i.enabled && i.text.trim()).length;
    return `${enabledCount} active message${enabledCount === 1 ? "" : "s"} • H:${state.ticker.heightPx}px`;
  }
  if (id === "lowerThird") {
    const active =
      state.lowerThird.items.find((i) => i.id === state.lowerThird.activeItemId) ??
      state.lowerThird.items[0];
    return active ? `${active.name} (${state.lowerThird.layoutVariant})` : "No active speaker";
  }
  const active =
    state.contact.items.find((i) => i.id === state.contact.activeItemId) ??
    state.contact.items[0];
  return active ? `${active.label}: ${active.numberText}` : "Play-Once / Pin";
}

export function ObsSourcesDock({
  state,
  selectedSource,
  ghostSources,
  showSafeGrid,
  measuredBoxes,
  onSelectSource,
  onToggleSafeGrid,
  onCommitPatch,
  onToggleLive,
  onToggleGhost,
  onToggleLock,
  onMoveOrder,
  onEditSourceTab,
}: ObsSourcesDockProps) {
  const order = state.scene?.order ?? ["banner", "ticker", "contact", "lowerThird"];
  const lockedMap = state.scene?.locked ?? {
    banner: false,
    ticker: false,
    lowerThird: false,
    contact: false,
  };

  const isSourceLive = (id: OverlaySourceId): boolean => {
    if (id === "banner") return Boolean(state.banner?.visible);
    if (id === "ticker") return state.ticker.visible;
    if (id === "lowerThird") return state.lowerThird.visible;
    return Boolean(state.contact.trigger);
  };

  const selectedBox = selectedSource ? measuredBoxes[selectedSource] : undefined;
  const selectedLocked = selectedSource ? lockedMap[selectedSource] : false;

  const getScalePct = (id: OverlaySourceId): number => {
    const s =
      id === "banner"
        ? (state.banner?.scale ?? 1)
        : id === "ticker"
          ? (state.ticker.scale ?? 1)
          : id === "lowerThird"
            ? state.lowerThird.scale
            : state.contact.scale;
    return Math.round(s * 100);
  };

  return (
    <div className="card-box obs-sources-dock">
      <div className="obs-dock-header">
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span style={{ fontSize: "12px", fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", color: "#cbd5e1" }}>
            Scene Sources
          </span>
          <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
            Click stage or row to move &amp; resize • Alt: no snap • Arrows: nudge
          </span>
        </div>

        <button
          type="button"
          className={`btn btn-sm ${showSafeGrid ? "btn-primary" : ""}`}
          onClick={onToggleSafeGrid}
          title="Toggle 90%/93% Safe Area & Center Crosshairs"
        >
          <Grid size={12} /> Safe Grid
        </button>
      </div>

      {/* Selected Source Transform Toolbar */}
      {selectedSource && (
        <div className="obs-transform-bar">
          <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
            <span className="pill-badge" style={{ background: "rgba(225, 29, 72, 0.18)", color: "#fda4af", borderColor: "rgba(244, 63, 94, 0.4)" }}>
              {SOURCE_LABELS[selectedSource]}
            </span>
            {selectedBox && (
              <span style={{ fontSize: "11px", fontFamily: "ui-monospace, monospace", color: "#94a3b8" }}>
                X:{selectedBox.x} Y:{selectedBox.y} • {selectedBox.w}×{selectedBox.h} • {getScalePct(selectedSource)}%
              </span>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "5px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={selectedLocked || !selectedBox}
              title="Center Horizontally on 1920px stage"
              onClick={() =>
                selectedBox &&
                void onCommitPatch(
                  computeCenterPatch(selectedSource, selectedBox, state, "h")
                )
              }
            >
              <AlignCenterHorizontal size={12} /> Center H
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={selectedLocked || !selectedBox}
              title="Center Vertically on 1080px stage"
              onClick={() =>
                selectedBox &&
                void onCommitPatch(
                  computeCenterPatch(selectedSource, selectedBox, state, "v")
                )
              }
            >
              <AlignCenterVertical size={12} /> Center V
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={selectedLocked || !selectedBox}
              title="Fit to Width"
              onClick={() =>
                selectedBox &&
                void onCommitPatch(
                  computeFitWidthPatch(selectedSource, selectedBox, state)
                )
              }
            >
              <Maximize2 size={12} /> Fit
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={selectedLocked}
              title="Reset Position & Scale"
              onClick={() =>
                void onCommitPatch(computeResetTransformPatch(selectedSource, state))
              }
            >
              <RotateCcw size={12} /> Reset
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              title="Open settings tab for this source"
              onClick={() => onEditSourceTab(selectedSource)}
            >
              <Sliders size={12} /> Edit Style
            </button>
          </div>
        </div>
      )}

      {/* OBS Top-to-Bottom Source Rows */}
      <div className="obs-sources-list">
        {order.map((id, idx) => {
          const isSelected = selectedSource === id;
          const isLive = isSourceLive(id);
          const isLocked = lockedMap[id];
          const isGhosted = !isLive && (ghostSources[id] || isSelected);

          return (
            <div
              key={id}
              className={`obs-source-row ${isSelected ? "selected" : ""}`}
              onClick={() => onSelectSource(isSelected ? null : id)}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0, flex: 1 }}>
                <div className="obs-order-btns" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="obs-icon-btn"
                    disabled={idx === 0}
                    title="Bring Forward (higher layer)"
                    onClick={() => onMoveOrder(id, "up")}
                  >
                    <ArrowUp size={11} />
                  </button>
                  <button
                    type="button"
                    className="obs-icon-btn"
                    disabled={idx === order.length - 1}
                    title="Send Backward (lower layer)"
                    onClick={() => onMoveOrder(id, "down")}
                  >
                    <ArrowDown size={11} />
                  </button>
                </div>

                <span className="obs-source-icon">{sourceIcon(id)}</span>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <span style={{ fontSize: "12.5px", fontWeight: 700, color: "#f1f5f9" }}>
                      {SOURCE_LABELS[id]}
                    </span>
                    <span
                      className={`pill-badge ${
                        isLive ? "pill-onair" : isGhosted ? "pill-ghost" : "pill-idle"
                      }`}
                      style={{ padding: "1px 6px", fontSize: "10px" }}
                    >
                      {isLive ? "ON AIR" : isGhosted ? "GHOST" : "OFF"}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: "11px",
                      color: "var(--text-muted)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {sourceSubtitle(id, state)}
                  </div>
                </div>
              </div>

              <div
                style={{ display: "flex", alignItems: "center", gap: "4px" }}
                onClick={(e) => e.stopPropagation()}
              >
                {!isLive && (
                  <button
                    type="button"
                    className={`obs-icon-btn ${ghostSources[id] ? "active-ghost" : ""}`}
                    title="Design Ghost Preview (position off-air without going live)"
                    onClick={() => onToggleGhost(id)}
                  >
                    <Ghost size={13} />
                  </button>
                )}

                <button
                  type="button"
                  className={`obs-icon-btn ${isLive ? "active-live" : ""}`}
                  title={
                    id === "contact"
                      ? isLive
                        ? "Hide Contact from Air"
                        : "Pin Contact ON AIR"
                      : isLive
                        ? "Hide from Air"
                        : "Show ON AIR"
                  }
                  onClick={() => onToggleLive(id)}
                >
                  {isLive ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>

                <button
                  type="button"
                  className={`obs-icon-btn ${isLocked ? "active-lock" : ""}`}
                  title={isLocked ? "Unlock Position & Size" : "Lock Position & Size"}
                  onClick={() => onToggleLock(id)}
                >
                  {isLocked ? <Lock size={13} /> : <Unlock size={13} />}
                </button>

                <button
                  type="button"
                  className="obs-icon-btn"
                  title="Edit Source Style & Content"
                  onClick={() => {
                    onSelectSource(id);
                    onEditSourceTab(id);
                  }}
                >
                  <Sliders size={13} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
