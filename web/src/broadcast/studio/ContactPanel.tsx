import { useState } from "react";
import { Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { DEFAULT_CONTACT_STYLE } from "../shared/presets";
import type {
  ContactAnimation,
  ContactConfig,
  ContactCustomStyle,
  ContactIconKind,
  ContactIconShape,
  ContactItem,
  ContactLayoutVariant,
  ContactPosition,
  FontAsset,
  LogoAsset,
  OverlayThemeStyle,
} from "../shared/types";
import { ContactPanelTransport } from "./ContactStatusWidgets";
import { LayerPresetsBar, type LayerPresetControls } from "./LayerPresetsBar";
import { LayerStyleEditor } from "./LayerStyleEditor";

interface ContactPanelProps {
  config: ContactConfig;
  logos: LogoAsset[];
  customFonts: FontAsset[];
  serverOffsetMs: number;
  fallbackTheme?: OverlayThemeStyle;
  layerPresets?: LayerPresetControls;
  onUpdateConfig: (patch: Partial<ContactConfig>) => Promise<void>;
  onTriggerContact: (
    itemId: string,
    action: "play" | "pause" | "resume" | "force_out" | "pin"
  ) => Promise<void>;
  onSnapshotUpdated?: (snapshot: any) => void;
}

const POSITION_GRID: { id: ContactPosition; label: string }[] = [
  { id: "top_left", label: "Top Left" },
  { id: "top_center", label: "Top Center" },
  { id: "top_right", label: "Top Right" },
  { id: "bottom_left", label: "Bottom Left" },
  { id: "bottom_center", label: "Bottom Center" },
  { id: "bottom_right", label: "Bottom Right" },
];

export function ContactPanel({
  config,
  logos,
  customFonts,
  serverOffsetMs,
  fallbackTheme,
  layerPresets,
  onUpdateConfig,
  onTriggerContact,
  onSnapshotUpdated,
}: ContactPanelProps) {
  const [label, setLabel] = useState("PRAYER LINE");
  const [numberText, setNumberText] = useState("");
  const [subText, setSubText] = useState("");
  const [iconKind, setIconKind] = useState<ContactIconKind>("phone");

  const cs = { ...DEFAULT_CONTACT_STYLE, ...(config.style ?? {}) };

  function patchStyle(patch: Partial<ContactCustomStyle>) {
    onUpdateConfig({ style: { ...cs, ...patch } });
  }

  function updateItem(id: string, patch: Partial<ContactItem>) {
    onUpdateConfig({
      items: config.items.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  }

  function addItem() {
    if (!numberText.trim()) return;
    const item: ContactItem = {
      id: `c_${Date.now()}`,
      label: label.trim() || "CONTACT",
      numberText: numberText.trim(),
      subText: subText.trim(),
      iconKind,
    };
    onUpdateConfig({
      items: [...config.items, item],
      activeItemId: item.id,
    });
    setNumberText("");
    setSubText("");
  }

  function removeItem(id: string) {
    const next = config.items.filter((i) => i.id !== id);
    onUpdateConfig({
      items: next,
      activeItemId:
        config.activeItemId === id ? (next[0]?.id ?? null) : config.activeItemId,
    });
  }

  const activeId = config.activeItemId ?? config.items[0]?.id ?? "";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <ContactPanelTransport
        trigger={config.trigger}
        serverOffsetMs={serverOffsetMs}
        activeId={activeId}
        onTriggerContact={onTriggerContact}
      />

      {layerPresets && fallbackTheme && (
        <LayerPresetsBar
          layer="contact"
          title="Contact Card Presets"
          activePresetId={layerPresets.activeLayerPresets?.contact}
          presets={layerPresets.presets}
          fallbackTheme={fallbackTheme}
          onApply={layerPresets.onApplyLayerPreset}
          onSaveNew={layerPresets.onSaveLayerPreset}
          onUpdateCustom={layerPresets.onUpdateLayerPreset}
          onDeleteCustom={layerPresets.onDeleteLayerPreset}
          onInheritGlobalTheme={layerPresets.onInheritGlobalTheme}
        />
      )}

      {/* Add Contact Number */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>Add Contact Number Card</div>
        <div className="form-grid-2">
          <label className="field-label">
            Top Label
            <input
              className="input"
              placeholder="PRAYER & COUNSELLING"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <label className="field-label">
            Phone / Contact No.
            <input
              className="input"
              placeholder="+91 93444 53277"
              value={numberText}
              onChange={(e) => setNumberText(e.target.value)}
            />
          </label>
          <label className="field-label">
            Sub-text (English or Tamil)
            <input
              className="input"
              placeholder="Call or WhatsApp anytime"
              value={subText}
              onChange={(e) => setSubText(e.target.value)}
            />
          </label>
          <label className="field-label">
            Badge Icon
            <select
              className="select"
              value={iconKind}
              onChange={(e) => setIconKind(e.target.value as ContactIconKind)}
            >
              <option value="phone">Phone Handset + Waves</option>
              <option value="whatsapp">WhatsApp Chat</option>
              <option value="prayer">Cross / Prayer Line</option>
              <option value="giving">Heart / Support</option>
              <option value="globe">Website / Social</option>
              <option value="logo">Berachah Logo</option>
            </select>
          </label>
        </div>
        <div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!numberText.trim()}
            onClick={addItem}
          >
            <Plus size={14} /> Save Contact Card
          </button>
        </div>
      </div>

      {/* Saved Contact Cards */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>
          Saved Contact Cards ({config.items.length})
        </div>
        {config.items.map((item) => {
          const isSelected = activeId === item.id;
          return (
            <div
              key={item.id}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                padding: "10px",
                borderRadius: "10px",
                background: "var(--bg-input)",
                border: isSelected
                  ? "1px solid rgba(56, 189, 248, 0.5)"
                  : "1px solid var(--border-subtle)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <span className={`pill-badge ${isSelected ? "pill-onair" : "pill-idle"}`}>
                  {isSelected ? "SELECTED" : "SAVED"}
                </span>
                <div style={{ display: "flex", gap: "6px" }}>
                  <button
                    type="button"
                    className="btn btn-live btn-sm"
                    onClick={() => onTriggerContact(item.id, "play")}
                  >
                    <Play size={13} /> Play Once
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={config.items.length <= 1}
                    onClick={() => removeItem(item.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              <div className="form-grid-2">
                <input
                  className="input"
                  value={item.label}
                  placeholder="Label"
                  onChange={(e) => updateItem(item.id, { label: e.target.value })}
                />
                <input
                  className="input"
                  value={item.numberText}
                  placeholder="Contact Number"
                  onChange={(e) => updateItem(item.id, { numberText: e.target.value })}
                />
                <input
                  className="input"
                  value={item.subText}
                  placeholder="Sub-text"
                  onChange={(e) => updateItem(item.id, { subText: e.target.value })}
                />
                <select
                  className="select"
                  value={item.iconKind}
                  onChange={(e) =>
                    updateItem(item.id, { iconKind: e.target.value as ContactIconKind })
                  }
                >
                  <option value="phone">Phone Handset</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="prayer">Cross / Prayer</option>
                  <option value="giving">Heart / Support</option>
                  <option value="globe">Globe / Web</option>
                  <option value="logo">Church Logo</option>
                </select>
              </div>
            </div>
          );
        })}
      </div>

      {/* Screen Position Grid */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>Screen Placement (6 Positions)</div>
        <div className="form-grid-3">
          {POSITION_GRID.map((pos) => {
            const active = config.position === pos.id;
            return (
              <button
                key={pos.id}
                type="button"
                className={`btn btn-sm ${active ? "btn-primary" : ""}`}
                onClick={() => onUpdateConfig({ position: pos.id })}
              >
                {pos.label}
              </button>
            );
          })}
        </div>

        <div className="form-grid-3">
          <label className="field-label">
            Scale ({Math.round(config.scale * 100)}%)
            <input
              type="range"
              min={0.25}
              max={2.5}
              step={0.05}
              value={config.scale}
              onChange={(e) => onUpdateConfig({ scale: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Fine X Offset ({config.offsetX}px)
            <input
              type="range"
              min={-960}
              max={960}
              step={4}
              value={config.offsetX}
              onChange={(e) => onUpdateConfig({ offsetX: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Fine Y Offset ({config.offsetY}px)
            <input
              type="range"
              min={-960}
              max={960}
              step={4}
              value={config.offsetY}
              onChange={(e) => onUpdateConfig({ offsetY: Number(e.target.value) })}
            />
          </label>
        </div>
      </div>

      {/* Layout, Animation, Typography & Spacing */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: "13px", fontWeight: 700 }}>
            Layout, Animation, Timing & Typography
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => patchStyle(DEFAULT_CONTACT_STYLE)}
          >
            <RotateCcw size={12} /> Reset All
          </button>
        </div>

        <div className="form-grid-2">
          <label className="field-label">
            Card Layout Variant
            <select
              className="select"
              value={cs.layoutVariant}
              onChange={(e) =>
                patchStyle({ layoutVariant: e.target.value as ContactLayoutVariant })
              }
            >
              <option value="studio_card">Studio Broadcast Card (3-Line)</option>
              <option value="compact_pill">Compact Top/Bottom Pill</option>
              <option value="split_badge_card">Split Floating Badge Card</option>
              <option value="minimal_strip">Minimal Accent Strip</option>
              <option value="full_banner">Full-Width Center-Logo Banner</option>
            </select>
          </label>
          <label className="field-label">
            Animation Style
            <select
              className="select"
              value={config.animation}
              onChange={(e) =>
                onUpdateConfig({ animation: e.target.value as ContactAnimation })
              }
            >
              <option value="obsidian_scan">Obsidian Scan Beam + Spine</option>
              <option value="brand_ribbon">Berachah Brand Ribbon</option>
              <option value="glass_pop">Spring Glass Pop (Great for Center)</option>
              <option value="minimal_slide">Edge Vertical Slide</option>
            </select>
          </label>
        </div>

        <div className="form-grid-3">
          <label className="field-label">
            Icon Shape
            <select
              className="select"
              value={cs.iconShape}
              onChange={(e) =>
                patchStyle({
                  iconShape: e.target.value as ContactIconShape,
                  showIcon: e.target.value !== "none",
                })
              }
            >
              <option value="squircle">Rounded Squircle</option>
              <option value="circle">Circle</option>
              <option value="none">Hide Icon</option>
            </select>
          </label>
          <label className="field-label">
            Icon / Logo Size ({cs.iconSizePx}px)
            <input
              type="range"
              min={38}
              max={200}
              step={2}
              value={cs.iconSizePx}
              onChange={(e) => patchStyle({ iconSizePx: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Logo (when Icon = Church Logo)
            <select
              className="select"
              value={cs.logoId}
              onChange={(e) => patchStyle({ logoId: e.target.value })}
            >
              {logos.map((logo) => (
                <option key={logo.id} value={logo.id}>
                  {logo.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            In Duration ({(config.inDurationMs / 1000).toFixed(1)}s)
            <input
              type="range"
              min={500}
              max={3500}
              step={100}
              value={config.inDurationMs}
              onChange={(e) =>
                onUpdateConfig({ inDurationMs: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Display Hold ({(config.holdDurationMs / 1000).toFixed(1)}s)
            <input
              type="range"
              min={2000}
              max={35000}
              step={500}
              value={config.holdDurationMs}
              onChange={(e) =>
                onUpdateConfig({ holdDurationMs: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Out Duration ({(config.outDurationMs / 1000).toFixed(1)}s)
            <input
              type="range"
              min={500}
              max={3500}
              step={100}
              value={config.outDurationMs}
              onChange={(e) =>
                onUpdateConfig({ outDurationMs: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Number Size ({cs.numberFontSizePx}px)
            <input
              type="range"
              min={20}
              max={96}
              step={1}
              value={cs.numberFontSizePx}
              onChange={(e) =>
                patchStyle({ numberFontSizePx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Label Size ({cs.labelFontSizePx}px)
            <input
              type="range"
              min={10}
              max={110}
              step={1}
              value={cs.labelFontSizePx}
              onChange={(e) =>
                patchStyle({ labelFontSizePx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Subtext Size ({cs.subTextFontSizePx}px)
            <input
              type="range"
              min={11}
              max={84}
              step={1}
              value={cs.subTextFontSizePx}
              onChange={(e) =>
                patchStyle({ subTextFontSizePx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Horizontal Padding ({cs.paddingX}px)
            <input
              type="range"
              min={12}
              max={52}
              step={2}
              value={cs.paddingX}
              onChange={(e) => patchStyle({ paddingX: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Vertical Padding ({cs.paddingY}px)
            <input
              type="range"
              min={6}
              max={30}
              step={1}
              value={cs.paddingY}
              onChange={(e) => patchStyle({ paddingY: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Number Spacing ({cs.letterSpacingPx}px)
            <input
              type="range"
              min={0}
              max={6}
              step={0.5}
              value={cs.letterSpacingPx}
              onChange={(e) =>
                patchStyle({ letterSpacingPx: Number(e.target.value) })
              }
            />
          </label>
        </div>

        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", fontSize: "13px" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={cs.showSpine}
              onChange={(e) => patchStyle({ showSpine: e.target.checked })}
            />
            Anchor Spine
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={cs.showDivider}
              onChange={(e) => patchStyle({ showDivider: e.target.checked })}
            />
            Vertical Divider
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={cs.showPulseRing}
              onChange={(e) => patchStyle({ showPulseRing: e.target.checked })}
            />
            Icon Pulse Ring
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={cs.showScanBeam}
              onChange={(e) => patchStyle({ showScanBeam: e.target.checked })}
            />
            Scan Reveal Beam
          </label>
        </div>
      </div>

      <LayerStyleEditor
        title="Contact Colors, Glass Blur & Font Override"
        styleValue={cs}
        customFonts={customFonts}
        onChange={(patch) => patchStyle(patch)}
        onReset={() => patchStyle(DEFAULT_CONTACT_STYLE)}
        onSnapshotUpdated={onSnapshotUpdated}
        extraColors={
          <div className="form-grid-2">
            {(
              [
                ["iconBgPrimary", "Icon Gradient Start"],
                ["iconBgSecondary", "Icon Gradient End"],
              ] as const
            ).map(([key, name]) => (
              <label key={key} className="field-label">
                {name}
                <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                  <input
                    type="color"
                    value={cs[key]}
                    onChange={(e) => patchStyle({ [key]: e.target.value })}
                    style={{
                      width: "32px",
                      height: "28px",
                      padding: 0,
                      border: "1px solid var(--border-subtle)",
                      borderRadius: "6px",
                      background: "transparent",
                      cursor: "pointer",
                    }}
                  />
                  <input
                    className="input"
                    value={cs[key]}
                    onChange={(e) => patchStyle({ [key]: e.target.value })}
                  />
                </div>
              </label>
            ))}
          </div>
        }
      />
    </div>
  );
}
