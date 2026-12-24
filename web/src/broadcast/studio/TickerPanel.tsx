import { useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pause, Play, Plus, Trash2 } from "lucide-react";
import { DEFAULT_LAYER_STYLE_OVERRIDE } from "../shared/presets";
import type {
  FontAsset,
  LayerStyleOverride,
  OverlayThemeStyle,
  TickerConfig,
  TickerEntranceAnim,
  TickerItem,
  TickerSeparator,
} from "../shared/types";
import { LayerPresetsBar, type LayerPresetControls } from "./LayerPresetsBar";
import { LayerStyleEditor } from "./LayerStyleEditor";

interface TickerPanelProps {
  ticker: TickerConfig;
  customFonts: FontAsset[];
  fallbackTheme?: OverlayThemeStyle;
  layerPresets?: LayerPresetControls;
  onUpdateTicker: (patch: Partial<TickerConfig>) => Promise<void>;
  onToggleTicker: (visible?: boolean) => Promise<void>;
  onSnapshotUpdated?: (snapshot: any) => void;
}

export function TickerPanel({
  ticker,
  customFonts,
  fallbackTheme,
  layerPresets,
  onUpdateTicker,
  onToggleTicker,
  onSnapshotUpdated,
}: TickerPanelProps) {
  const [newLabel, setNewLabel] = useState("");
  const [newText, setNewText] = useState("");

  function updateItem(id: string, patch: Partial<TickerItem>) {
    onUpdateTicker({
      items: ticker.items.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  }

  function moveItem(index: number, delta: -1 | 1) {
    const next = [...ticker.items];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onUpdateTicker({ items: next });
  }

  function removeItem(id: string) {
    onUpdateTicker({ items: ticker.items.filter((i) => i.id !== id) });
  }

  function addItem() {
    const clean = newText.trim();
    if (!clean) return;
    const item: TickerItem = {
      id: `t_${Date.now()}`,
      label: newLabel.trim() || "Announcement",
      text: clean,
      enabled: true,
    };
    onUpdateTicker({ items: [...ticker.items, item] });
    setNewLabel("");
    setNewText("");
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div className="card-box" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
        <div>
          <div style={{ fontSize: "14px", fontWeight: 700 }}>
            Bottom Scrolling Ticker
          </div>
          <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
            Smooth 60fps infinite bilingual announcement marquee
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn"
            onClick={() => onUpdateTicker({ pauseScroll: !ticker.pauseScroll })}
          >
            {ticker.pauseScroll ? <Play size={14} /> : <Pause size={14} />}
            {ticker.pauseScroll ? "Resume Scroll" : "Pause Scroll"}
          </button>
          <button
            type="button"
            className={`btn ${ticker.visible ? "btn-danger" : "btn-live"}`}
            onClick={() => onToggleTicker()}
          >
            {ticker.visible ? <EyeOff size={15} /> : <Eye size={15} />}
            {ticker.visible ? "Hide Ticker" : "Show Ticker ON AIR"}
          </button>
        </div>
      </div>

      {layerPresets && fallbackTheme && (
        <LayerPresetsBar
          layer="ticker"
          title="Ticker Layer Presets"
          activePresetId={layerPresets.activeLayerPresets?.ticker}
          presets={layerPresets.presets}
          fallbackTheme={fallbackTheme}
          onApply={layerPresets.onApplyLayerPreset}
          onSaveNew={layerPresets.onSaveLayerPreset}
          onUpdateCustom={layerPresets.onUpdateLayerPreset}
          onDeleteCustom={layerPresets.onDeleteLayerPreset}
          onInheritGlobalTheme={layerPresets.onInheritGlobalTheme}
        />
      )}

      {/* Add New Scrolling Text */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>Add Scrolling Announcement</div>
        <div className="form-grid-2">
          <label className="field-label">
            Short Label
            <input
              className="input"
              placeholder="e.g. Friday Prayer"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
            />
          </label>
          <label className="field-label">
            Scrolling Message (English or Tamil)
            <input
              className="input"
              placeholder="Type your announcement text..."
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") addItem();
              }}
            />
          </label>
        </div>
        <div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!newText.trim()}
            onClick={addItem}
          >
            <Plus size={14} /> Add to Ticker Queue
          </button>
        </div>
      </div>

      {/* Ticker Items Queue */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>
          Ticker Queue ({ticker.items.filter((i) => i.enabled).length} enabled)
        </div>
        {ticker.items.map((item, idx) => (
          <div
            key={item.id}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "8px",
              padding: "10px",
              borderRadius: "10px",
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              opacity: item.enabled ? 1 : 0.55,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <input
                type="checkbox"
                checked={item.enabled}
                onChange={(e) => updateItem(item.id, { enabled: e.target.checked })}
              />
              <input
                className="input"
                style={{ maxWidth: "160px", padding: "4px 8px", fontSize: "12px" }}
                value={item.label}
                onChange={(e) => updateItem(item.id, { label: e.target.value })}
              />
              <div style={{ marginLeft: "auto", display: "flex", gap: "4px" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={idx === 0}
                  onClick={() => moveItem(idx, -1)}
                >
                  <ArrowUp size={12} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={idx === ticker.items.length - 1}
                  onClick={() => moveItem(idx, 1)}
                >
                  <ArrowDown size={12} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => removeItem(item.id)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
            <input
              className="input"
              value={item.text}
              onChange={(e) => updateItem(item.id, { text: e.target.value })}
            />
          </div>
        ))}
      </div>

      {/* Motion & Geometry Settings */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>Ticker Animation & Layout</div>
        <div className="form-grid-3">
          <label className="field-label">
            Scroll Speed ({ticker.speedPxPerSec} px/s)
            <input
              type="range"
              min={30}
              max={240}
              step={5}
              value={ticker.speedPxPerSec}
              onChange={(e) => onUpdateTicker({ speedPxPerSec: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Font Size ({ticker.fontSizePx}px)
            <input
              type="range"
              min={16}
              max={36}
              step={1}
              value={ticker.fontSizePx}
              onChange={(e) => onUpdateTicker({ fontSizePx: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Bar Height ({ticker.heightPx}px)
            <input
              type="range"
              min={34}
              max={180}
              step={2}
              value={ticker.heightPx}
              onChange={(e) => onUpdateTicker({ heightPx: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Bottom Margin ({ticker.bottomOffsetPx}px)
            <input
              type="range"
              min={-20}
              max={1000}
              step={2}
              value={ticker.bottomOffsetPx}
              onChange={(e) => onUpdateTicker({ bottomOffsetPx: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Side Margin ({ticker.horizontalMarginPx}px)
            <input
              type="range"
              min={0}
              max={760}
              step={4}
              value={ticker.horizontalMarginPx}
              onChange={(e) =>
                onUpdateTicker({ horizontalMarginPx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Scale ({Math.round((ticker.scale ?? 1) * 100)}%)
            <input
              type="range"
              min={0.25}
              max={2.5}
              step={0.05}
              value={ticker.scale ?? 1}
              onChange={(e) => onUpdateTicker({ scale: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Horizontal Offset ({ticker.offsetX ?? 0}px)
            <input
              type="range"
              min={-960}
              max={960}
              step={4}
              value={ticker.offsetX ?? 0}
              onChange={(e) => onUpdateTicker({ offsetX: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Entrance Animation
            <select
              className="select"
              value={ticker.entranceAnim}
              onChange={(e) =>
                onUpdateTicker({ entranceAnim: e.target.value as TickerEntranceAnim })
              }
            >
              <option value="slide_up">Slide Up</option>
              <option value="curtain_wipe">Curtain Wipe</option>
              <option value="expand_center">Center Expand</option>
              <option value="fade">Soft Fade</option>
            </select>
          </label>
          <label className="field-label">
            Item Gap ({ticker.itemGapPx ?? 28}px)
            <input
              type="range"
              min={12}
              max={80}
              step={2}
              value={ticker.itemGapPx ?? 28}
              onChange={(e) => onUpdateTicker({ itemGapPx: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Edge Fade ({ticker.edgeFadePx ?? 28}px)
            <input
              type="range"
              min={0}
              max={64}
              step={2}
              value={ticker.edgeFadePx ?? 28}
              onChange={(e) => onUpdateTicker({ edgeFadePx: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Font Weight ({ticker.fontWeight ?? 600})
            <input
              type="range"
              min={400}
              max={800}
              step={100}
              value={ticker.fontWeight ?? 600}
              onChange={(e) => onUpdateTicker({ fontWeight: Number(e.target.value) })}
            />
          </label>
        </div>

        <div className="form-grid-2">
          <label className="field-label">
            Anchor Badge Label
            <input
              className="input"
              value={ticker.badgeText}
              onChange={(e) => onUpdateTicker({ badgeText: e.target.value })}
            />
          </label>
          <label className="field-label">
            Item Separator Icon
            <select
              className="select"
              value={ticker.separator}
              onChange={(e) =>
                onUpdateTicker({ separator: e.target.value as TickerSeparator })
              }
            >
              <option value="cross">Cross (✝)</option>
              <option value="diamond">Diamond (◆)</option>
              <option value="dot">Bullet (•)</option>
              <option value="bar">Pipe (|)</option>
            </select>
          </label>
        </div>

        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", fontSize: "13px" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={ticker.showBadge}
              onChange={(e) => onUpdateTicker({ showBadge: e.target.checked })}
            />
            Show Left Badge
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={ticker.showLogoInBadge}
              onChange={(e) => onUpdateTicker({ showLogoInBadge: e.target.checked })}
            />
            Logo in Badge
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={ticker.liveDotPulse}
              onChange={(e) => onUpdateTicker({ liveDotPulse: e.target.checked })}
            />
            Live Pulse Dot
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={ticker.uppercase}
              onChange={(e) => onUpdateTicker({ uppercase: e.target.checked })}
            />
            Uppercase Text
          </label>
        </div>
      </div>

      <LayerStyleEditor
        title="Ticker Colors, Glass Blur & Font Override"
        styleValue={ticker.style}
        customFonts={customFonts}
        onChange={(patch: Partial<LayerStyleOverride>) =>
          onUpdateTicker({
            style: { ...DEFAULT_LAYER_STYLE_OVERRIDE, ...(ticker.style ?? {}), ...patch },
          })
        }
        onReset={() => onUpdateTicker({ style: { ...DEFAULT_LAYER_STYLE_OVERRIDE } })}
        onSnapshotUpdated={onSnapshotUpdated}
      />
    </div>
  );
}
