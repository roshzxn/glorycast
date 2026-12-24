import { useState, type ChangeEvent } from "react";
import { Eye, EyeOff, Plus, Sparkles, Trash2, Type, Upload } from "lucide-react";
import {
  DEFAULT_LAYER_STYLE_OVERRIDE,
  LOWER_THIRD_ANIMATIONS,
  LOWER_THIRD_LAYOUT_VARIANTS,
} from "../shared/presets";
import type {
  FontAsset,
  LayerStyleOverride,
  LogoAsset,
  LogoEntrance,
  LogoShape,
  LowerThirdAnimation,
  LowerThirdConfig,
  LowerThirdItem,
  LowerThirdLayoutVariant,
  LowerThirdPosition,
  OverlayThemeStyle,
} from "../shared/types";
import { FontSelector } from "./FontSelector";
import { LayerPresetsBar, type LayerPresetControls } from "./LayerPresetsBar";
import { LayerStyleEditor } from "./LayerStyleEditor";

interface LowerThirdPanelProps {
  config: LowerThirdConfig;
  logos: LogoAsset[];
  customFonts: FontAsset[];
  fallbackTheme?: OverlayThemeStyle;
  layerPresets?: LayerPresetControls;
  onUpdateConfig: (patch: Partial<LowerThirdConfig>) => Promise<void>;
  onShowSpeaker: (itemId: string) => Promise<void>;
  onHideSpeaker: () => Promise<void>;
  onUploadLogo: (name: string, dataUrl: string) => Promise<void>;
  onDeleteLogo: (id: string) => Promise<void>;
  onSnapshotUpdated?: (snapshot: any) => void;
}

export function LowerThirdPanel({
  config,
  logos,
  customFonts,
  fallbackTheme,
  layerPresets,
  onUpdateConfig,
  onShowSpeaker,
  onHideSpeaker,
  onUploadLogo,
  onDeleteLogo,
  onSnapshotUpdated,
}: LowerThirdPanelProps) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [subLabel, setSubLabel] = useState("");
  const [badgeText, setBadgeText] = useState("MESSAGE");

  function updateItem(id: string, patch: Partial<LowerThirdItem>) {
    onUpdateConfig({
      items: config.items.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  }

  function addSpeaker() {
    if (!name.trim()) return;
    const item: LowerThirdItem = {
      id: `lt_${Date.now()}`,
      name: name.trim(),
      role: role.trim(),
      subLabel: subLabel.trim(),
      badgeText: badgeText.trim(),
      logoId: logos[0]?.id ?? "berachah-default",
    };
    onUpdateConfig({
      items: [...config.items, item],
      activeItemId: item.id,
    });
    setName("");
    setRole("");
    setSubLabel("");
  }

  function removeSpeaker(id: string) {
    const next = config.items.filter((i) => i.id !== id);
    onUpdateConfig({
      items: next,
      activeItemId:
        config.activeItemId === id ? (next[0]?.id ?? null) : config.activeItemId,
    });
  }

  function handleLogoFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onUploadLogo(file.name.replace(/\.[^.]+$/, ""), reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div className="card-box" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: "14px", fontWeight: 700 }}>Name Lower-Third with Logo</div>
          <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
            1-click speaker/singer cards paired with your Berachah circular seal
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <button
            type="button"
            className="btn btn-live"
            onClick={() =>
              onShowSpeaker(config.activeItemId ?? config.items[0]?.id ?? "")
            }
          >
            <Eye size={15} /> Show Selected
          </button>
          <button type="button" className="btn btn-danger" onClick={onHideSpeaker}>
            <EyeOff size={15} /> Hide
          </button>
        </div>
      </div>

      {layerPresets && fallbackTheme && (
        <LayerPresetsBar
          layer="lowerThird"
          title="Lower-Third Layer Presets"
          activePresetId={layerPresets.activeLayerPresets?.lowerThird}
          presets={layerPresets.presets}
          fallbackTheme={fallbackTheme}
          onApply={layerPresets.onApplyLayerPreset}
          onSaveNew={layerPresets.onSaveLayerPreset}
          onUpdateCustom={layerPresets.onUpdateLayerPreset}
          onDeleteCustom={layerPresets.onDeleteLayerPreset}
          onInheritGlobalTheme={layerPresets.onInheritGlobalTheme}
        />
      )}

      {/* Overlay Layout Design Selector (Existing + 8 Mixkit Styles) */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: "13px", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
              <Sparkles size={14} /> Lower-Third Overlay Design ({LOWER_THIRD_LAYOUT_VARIANTS.length} Styles)
            </div>
            <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>
              Switch between your original Berachah card & 12 Mixkit-inspired lightweight overlays inside 1 OBS source
            </div>
          </div>
        </div>
        <div className="form-grid-3">
          {LOWER_THIRD_LAYOUT_VARIANTS.map((v) => {
            const selected = (config.layoutVariant ?? "berachah_card") === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => onUpdateConfig({ layoutVariant: v.id as LowerThirdLayoutVariant })}
                style={{
                  textAlign: "left",
                  padding: "9px 11px",
                  borderRadius: "10px",
                  cursor: "pointer",
                  background: selected ? "rgba(56, 189, 248, 0.14)" : "var(--bg-input)",
                  border: selected
                    ? "1.5px solid #38bdf8"
                    : "1px solid var(--border-subtle)",
                  color: "inherit",
                  display: "flex",
                  flexDirection: "column",
                  gap: "3px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
                  <span style={{ fontSize: "12px", fontWeight: 700 }}>{v.name}</span>
                </div>
                <span style={{ fontSize: "10px", fontWeight: 700, color: selected ? "#7dd3fc" : "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  {v.family}
                </span>
                <span style={{ fontSize: "11px", color: "var(--text-muted)", lineHeight: 1.3 }}>
                  {v.description}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Add Speaker / Singer */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>Add Speaker / Singer Name</div>
        <div className="form-grid-2">
          <label className="field-label">
            Name (English or Tamil)
            <input
              className="input"
              placeholder="e.g. Ps. John Samuel"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="field-label">
            Role / Ministry Title
            <input
              className="input"
              placeholder="e.g. Senior Pastor • Berachah Assembly"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            />
          </label>
          <label className="field-label">
            Top Badge Pill (optional)
            <input
              className="input"
              placeholder="MESSAGE / WORSHIP / TESTIMONY"
              value={badgeText}
              onChange={(e) => setBadgeText(e.target.value)}
            />
          </label>
          <label className="field-label">
            Sub-Label (optional)
            <input
              className="input"
              placeholder="e.g. Sunday Morning Service"
              value={subLabel}
              onChange={(e) => setSubLabel(e.target.value)}
            />
          </label>
        </div>
        <div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!name.trim()}
            onClick={addSpeaker}
          >
            <Plus size={14} /> Add to Cast Roster
          </button>
        </div>
      </div>

      {/* Saved Speakers Roster */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>
          Saved Cast Roster ({config.items.length})
        </div>
        {config.items.map((item) => {
          const isActive = config.activeItemId === item.id;
          const isLive = isActive && config.visible;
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
                border: isLive
                  ? "1px solid rgba(16, 185, 129, 0.6)"
                  : isActive
                    ? "1px solid rgba(56, 189, 248, 0.5)"
                    : "1px solid var(--border-subtle)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <span className={`pill-badge ${isLive ? "pill-onair" : "pill-idle"}`}>
                  {isLive ? "ON AIR" : isActive ? "SELECTED" : "READY"}
                </span>
                <div style={{ display: "flex", gap: "6px" }}>
                  <button
                    type="button"
                    className="btn btn-live btn-sm"
                    onClick={() => onShowSpeaker(item.id)}
                  >
                    <Eye size={13} /> Go Live
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={config.items.length <= 1}
                    onClick={() => removeSpeaker(item.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
              <div className="form-grid-2">
                <input
                  className="input"
                  value={item.name}
                  placeholder="Name"
                  onChange={(e) => updateItem(item.id, { name: e.target.value })}
                />
                <input
                  className="input"
                  value={item.role}
                  placeholder="Role / Title"
                  onChange={(e) => updateItem(item.id, { role: e.target.value })}
                />
                <input
                  className="input"
                  value={item.badgeText}
                  placeholder="Badge (e.g. MESSAGE)"
                  onChange={(e) => updateItem(item.id, { badgeText: e.target.value })}
                />
                <input
                  className="input"
                  value={item.subLabel}
                  placeholder="Sub-Label (e.g. Sunday Morning)"
                  onChange={(e) => updateItem(item.id, { subLabel: e.target.value })}
                />
                <select
                  className="select"
                  value={item.logoId}
                  onChange={(e) => updateItem(item.id, { logoId: e.target.value })}
                >
                  {logos.map((logo) => (
                    <option key={logo.id} value={logo.id}>
                      Logo: {logo.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>

      {/* Animation, Timing & Logo Styling */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: "13px", fontWeight: 700 }}>Animation, Logo & Position</div>
          <label className="btn btn-sm" style={{ cursor: "pointer" }}>
            <Upload size={13} /> Upload Custom Logo
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              style={{ display: "none" }}
              onChange={handleLogoFile}
            />
          </label>
        </div>

        <div className="form-grid-3">
          <label className="field-label">
            Entrance Animation ({LOWER_THIRD_ANIMATIONS.length})
            <select
              className="select"
              value={config.animation}
              onChange={(e) =>
                onUpdateConfig({ animation: e.target.value as LowerThirdAnimation })
              }
            >
              {LOWER_THIRD_ANIMATIONS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} — {a.description}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Screen Position
            <select
              className="select"
              value={config.position}
              onChange={(e) =>
                onUpdateConfig({ position: e.target.value as LowerThirdPosition })
              }
            >
              <option value="bottom_left">Bottom Left</option>
              <option value="bottom_center">Bottom Center</option>
              <option value="bottom_right">Bottom Right</option>
            </select>
          </label>
          <label className="field-label">
            Auto-Hide ({config.autoHideSec === 0 ? "Manual Hold" : `${config.autoHideSec}s`})
            <input
              type="range"
              min={0}
              max={30}
              step={1}
              value={config.autoHideSec}
              onChange={(e) => onUpdateConfig({ autoHideSec: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Logo Shape
            <select
              className="select"
              value={config.logoShape}
              onChange={(e) =>
                onUpdateConfig({ logoShape: e.target.value as LogoShape })
              }
            >
              <option value="circle">Circular Emblem</option>
              <option value="rounded_square">Rounded Square</option>
              <option value="none">Hide Logo</option>
            </select>
          </label>
          <label className="field-label">
            Logo Entrance
            <select
              className="select"
              value={config.logoEntrance}
              onChange={(e) =>
                onUpdateConfig({ logoEntrance: e.target.value as LogoEntrance })
              }
            >
              <option value="spin_settle">Spin & Settle</option>
              <option value="pop_scale">Pop Scale</option>
              <option value="fade">Soft Fade</option>
            </select>
          </label>
          <label className="field-label">
            Logo Size ({config.logoSizePx}px)
            <input
              type="range"
              min={48}
              max={200}
              step={2}
              value={config.logoSizePx}
              onChange={(e) => onUpdateConfig({ logoSizePx: Number(e.target.value) })}
            />
          </label>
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
              max={400}
              step={4}
              value={config.offsetY}
              onChange={(e) => onUpdateConfig({ offsetY: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Logo Side
            <select
              className="select"
              value={config.logoPosition ?? "left"}
              onChange={(e) =>
                onUpdateConfig({ logoPosition: e.target.value as "left" | "right" })
              }
            >
              <option value="left">Logo on Left</option>
              <option value="right">Logo on Right</option>
            </select>
          </label>
          <label className="field-label">
            Text Alignment
            <select
              className="select"
              value={config.textAlign ?? "left"}
              onChange={(e) =>
                onUpdateConfig({
                  textAlign: e.target.value as "left" | "center" | "right",
                })
              }
            >
              <option value="left">Left Aligned</option>
              <option value="center">Center Aligned</option>
              <option value="right">Right Aligned</option>
            </select>
          </label>
          <label className="field-label">
            Name Size ({config.nameFontSizePx ?? 34}px)
            <input
              type="range"
              min={20}
              max={110}
              step={1}
              value={config.nameFontSizePx ?? 34}
              onChange={(e) =>
                onUpdateConfig({ nameFontSizePx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Role Size ({config.roleFontSizePx ?? 20}px)
            <input
              type="range"
              min={12}
              max={84}
              step={1}
              value={config.roleFontSizePx ?? 20}
              onChange={(e) =>
                onUpdateConfig({ roleFontSizePx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Badge / SubLabel Size ({config.badgeFontSizePx ?? 12}px)
            <input
              type="range"
              min={10}
              max={72}
              step={1}
              value={config.badgeFontSizePx ?? 12}
              onChange={(e) =>
                onUpdateConfig({ badgeFontSizePx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Card Padding X ({config.paddingX ?? 28}px)
            <input
              type="range"
              min={12}
              max={54}
              step={2}
              value={config.paddingX ?? 28}
              onChange={(e) => onUpdateConfig({ paddingX: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Card Padding Y ({config.paddingY ?? 14}px)
            <input
              type="range"
              min={6}
              max={30}
              step={1}
              value={config.paddingY ?? 14}
              onChange={(e) => onUpdateConfig({ paddingY: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            In Duration ({((config.inDurationMs ?? 1150) / 1000).toFixed(2)}s)
            <input
              type="range"
              min={400}
              max={2500}
              step={50}
              value={config.inDurationMs ?? 1150}
              onChange={(e) =>
                onUpdateConfig({ inDurationMs: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Out Duration ({((config.outDurationMs ?? 850) / 1000).toFixed(2)}s)
            <input
              type="range"
              min={400}
              max={2200}
              step={50}
              value={config.outDurationMs ?? 850}
              onChange={(e) =>
                onUpdateConfig({ outDurationMs: Number(e.target.value) })
              }
            />
          </label>
        </div>

        <div style={{ display: "flex", gap: "14px", alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={config.logoGlow}
              onChange={(e) => onUpdateConfig({ logoGlow: e.target.checked })}
            />
            Logo Rim Glow
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={config.showSpine ?? true}
              onChange={(e) => onUpdateConfig({ showSpine: e.target.checked })}
            />
            Anchor Spine
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={config.showBadge ?? true}
              onChange={(e) => onUpdateConfig({ showBadge: e.target.checked })}
            />
            Show Badge Pill
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={config.showSubLabel ?? true}
              onChange={(e) => onUpdateConfig({ showSubLabel: e.target.checked })}
            />
            Show Sub-Label
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "13px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={config.showDividerLine ?? true}
              onChange={(e) => onUpdateConfig({ showDividerLine: e.target.checked })}
            />
            Show Divider / Line
          </label>
          {logos
            .filter((l) => !l.builtin)
            .map((l) => (
              <span key={l.id} className="pill-badge pill-idle" style={{ gap: "8px" }}>
                {l.name}
                <button
                  type="button"
                  onClick={() => onDeleteLogo(l.id)}
                  style={{ background: "none", border: "none", color: "#f87171", cursor: "pointer", padding: 0 }}
                >
                  ×
                </button>
              </span>
            ))}
        </div>

        {/* Geometry & Bar Tuning */}
        <div className="form-grid-3">
          <label className="field-label">
            Accent Bar / Spine Width ({config.accentBarWidthPx ?? 6}px)
            <input
              type="range"
              min={2}
              max={16}
              step={1}
              value={config.accentBarWidthPx ?? 6}
              onChange={(e) =>
                onUpdateConfig({ accentBarWidthPx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Badge Corner Radius ({(config.badgeRadiusPx ?? 999) >= 100 ? "Pill" : `${config.badgeRadiusPx}px`})
            <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              <input
                type="range"
                min={0}
                max={24}
                step={1}
                value={Math.min(24, config.badgeRadiusPx ?? 999)}
                onChange={(e) =>
                  onUpdateConfig({ badgeRadiusPx: Number(e.target.value) })
                }
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className={`btn btn-sm ${(config.badgeRadiusPx ?? 999) >= 100 ? "btn-primary" : ""}`}
                onClick={() =>
                  onUpdateConfig({
                    badgeRadiusPx: (config.badgeRadiusPx ?? 999) >= 100 ? 4 : 999,
                  })
                }
              >
                Pill
              </button>
            </div>
          </label>
          <label className="field-label">
            3D Shadow Offset ({config.shadowDepthPx ?? 9}px)
            <input
              type="range"
              min={0}
              max={24}
              step={1}
              value={config.shadowDepthPx ?? 9}
              onChange={(e) =>
                onUpdateConfig({ shadowDepthPx: Number(e.target.value) })
              }
            />
          </label>
        </div>
      </div>

      {/* Custom Typography & Installed Local Fonts */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div>
          <div style={{ fontSize: "13px", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
            <Type size={14} /> Custom Fonts (Local OS + Uploaded), Weights & Spacing
          </div>
          <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>
            Install any font on your computer and click Scan, or upload a .ttf/.otf/.woff2 file directly
          </div>
        </div>

        <div className="form-grid-2">
          <FontSelector
            label="Name / Headline Font"
            value={config.nameFontFamily ?? ""}
            emptyLabel="Inherit Layer Font"
            customFonts={customFonts}
            onChange={(nameFontFamily) => onUpdateConfig({ nameFontFamily })}
            onSnapshotUpdated={onSnapshotUpdated}
          />
          <FontSelector
            label="Role / Subtitle Font"
            value={config.roleFontFamily ?? ""}
            emptyLabel="Inherit Layer Font"
            customFonts={customFonts}
            onChange={(roleFontFamily) => onUpdateConfig({ roleFontFamily })}
            onSnapshotUpdated={onSnapshotUpdated}
          />
        </div>

        <div className="form-grid-3">
          <label className="field-label">
            Name Weight ({config.nameFontWeight ?? 800})
            <input
              type="range"
              min={300}
              max={900}
              step={100}
              value={config.nameFontWeight ?? 800}
              onChange={(e) =>
                onUpdateConfig({ nameFontWeight: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Role Weight ({config.roleFontWeight ?? 600})
            <input
              type="range"
              min={300}
              max={900}
              step={100}
              value={config.roleFontWeight ?? 600}
              onChange={(e) =>
                onUpdateConfig({ roleFontWeight: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Line Spacing / Gap ({config.textGapPx ?? 3}px)
            <input
              type="range"
              min={0}
              max={18}
              step={1}
              value={config.textGapPx ?? 3}
              onChange={(e) =>
                onUpdateConfig({ textGapPx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Name Letter Spacing ({config.nameLetterSpacingPx ?? 0}px)
            <input
              type="range"
              min={-2}
              max={14}
              step={0.5}
              value={config.nameLetterSpacingPx ?? 0}
              onChange={(e) =>
                onUpdateConfig({ nameLetterSpacingPx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Role Letter Spacing ({config.roleLetterSpacingPx ?? 0.3}px)
            <input
              type="range"
              min={-1}
              max={14}
              step={0.5}
              value={config.roleLetterSpacingPx ?? 0.3}
              onChange={(e) =>
                onUpdateConfig({ roleLetterSpacingPx: Number(e.target.value) })
              }
            />
          </label>
        </div>

        <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap", fontSize: "13px" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={Boolean(config.nameUppercase)}
              onChange={(e) => onUpdateConfig({ nameUppercase: e.target.checked })}
            />
            Name UPPERCASE
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={Boolean(config.nameItalic)}
              onChange={(e) => onUpdateConfig({ nameItalic: e.target.checked })}
            />
            Name <em>Italic</em>
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={Boolean(config.roleUppercase)}
              onChange={(e) => onUpdateConfig({ roleUppercase: e.target.checked })}
            />
            Role UPPERCASE
          </label>
        </div>
      </div>

      <LayerStyleEditor
        title="Lower-Third Colors, Glass Blur & Font Override"
        styleValue={config.style}
        customFonts={customFonts}
        onChange={(patch: Partial<LayerStyleOverride>) =>
          onUpdateConfig({
            style: { ...DEFAULT_LAYER_STYLE_OVERRIDE, ...(config.style ?? {}), ...patch },
          })
        }
        onReset={() => onUpdateConfig({ style: { ...DEFAULT_LAYER_STYLE_OVERRIDE } })}
        onSnapshotUpdated={onSnapshotUpdated}
      />
    </div>
  );
}
