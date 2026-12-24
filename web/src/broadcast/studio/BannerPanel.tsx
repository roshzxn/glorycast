import { useState } from "react";
import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { DEFAULT_LAYER_STYLE_OVERRIDE, createInitialBannerConfig } from "../shared/presets";
import type {
  BannerAnimation,
  BannerConfig,
  BannerItem,
  BannerLayoutVariant,
  FontAsset,
  LayerStyleOverride,
  LogoAsset,
  LogoShape,
  OverlayThemeStyle,
} from "../shared/types";
import { LayerPresetsBar, type LayerPresetControls } from "./LayerPresetsBar";
import { LayerStyleEditor } from "./LayerStyleEditor";

interface BannerPanelProps {
  config?: BannerConfig;
  logos: LogoAsset[];
  customFonts: FontAsset[];
  fallbackTheme?: OverlayThemeStyle;
  layerPresets?: LayerPresetControls;
  onUpdateConfig: (patch: Partial<BannerConfig>) => Promise<void>;
  onToggleBanner: (visible?: boolean) => Promise<void>;
  onSnapshotUpdated?: (snapshot: any) => void;
}

export function BannerPanel({
  config: rawConfig,
  logos,
  customFonts,
  fallbackTheme,
  layerPresets,
  onUpdateConfig,
  onToggleBanner,
  onSnapshotUpdated,
}: BannerPanelProps) {
  const config = rawConfig ?? createInitialBannerConfig();

  const [leftTitle, setLeftTitle] = useState("");
  const [rightHeading, setRightHeading] = useState("");
  const [rightSubtext, setRightSubtext] = useState("");
  const [badgeText, setBadgeText] = useState("");

  function updateItem(id: string, patch: Partial<BannerItem>) {
    void onUpdateConfig({
      items: config.items.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  }

  function addItem() {
    if (!leftTitle.trim() && !rightSubtext.trim()) return;
    const item: BannerItem = {
      id: `b-${Date.now().toString(36)}`,
      leftTitle: leftTitle.trim() || "ஜெபவேளை",
      rightHeading: rightHeading.trim(),
      rightSubtext: rightSubtext.trim(),
      badgeText: badgeText.trim(),
      logoId: logos[0]?.id ?? "berachah-default",
    };
    void onUpdateConfig({
      items: [...config.items, item],
      activeItemId: item.id,
    });
    setLeftTitle("");
    setRightHeading("");
    setRightSubtext("");
    setBadgeText("");
  }

  function removeItem(id: string) {
    const next = config.items.filter((i) => i.id !== id);
    void onUpdateConfig({
      items: next,
      activeItemId:
        config.activeItemId === id ? (next[0]?.id ?? null) : config.activeItemId,
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div className="card-box" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: "14px", fontWeight: 700 }}>
            Full-Width Center-Logo Banner
          </div>
          <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
            Bold left title, centered church emblem &amp; right contact/service block
          </div>
        </div>
        <button
          type="button"
          className={`btn ${config.visible ? "btn-danger" : "btn-live"}`}
          onClick={() => void onToggleBanner()}
        >
          {config.visible ? <EyeOff size={15} /> : <Eye size={15} />}
          {config.visible ? "Hide Banner" : "Show Banner ON AIR"}
        </button>
      </div>

      {layerPresets && fallbackTheme && (
        <LayerPresetsBar
          layer="banner"
          title="Banner Presets (Solid & Gradient)"
          activePresetId={layerPresets.activeLayerPresets?.banner}
          presets={layerPresets.presets}
          fallbackTheme={fallbackTheme}
          onApply={layerPresets.onApplyLayerPreset}
          onSaveNew={layerPresets.onSaveLayerPreset}
          onUpdateCustom={layerPresets.onUpdateLayerPreset}
          onDeleteCustom={layerPresets.onDeleteLayerPreset}
          onInheritGlobalTheme={layerPresets.onInheritGlobalTheme}
        />
      )}

      {/* Add Banner Item */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>Add Banner Card</div>
        <div className="form-grid-2">
          <label className="field-label">
            Left Heading (Tamil / English)
            <input
              className="input"
              placeholder="e.g. ஜெபவேளை"
              value={leftTitle}
              onChange={(e) => setLeftTitle(e.target.value)}
            />
          </label>
          <label className="field-label">
            Right Top Label
            <input
              className="input"
              placeholder="e.g. தொடர்புக்கு:"
              value={rightHeading}
              onChange={(e) => setRightHeading(e.target.value)}
            />
          </label>
          <label className="field-label">
            Right Phone / Subtext
            <input
              className="input"
              placeholder="e.g. +91 9344453277"
              value={rightSubtext}
              onChange={(e) => setRightSubtext(e.target.value)}
            />
          </label>
          <label className="field-label">
            Optional Small Badge
            <input
              className="input"
              placeholder="e.g. LIVE / WORSHIP"
              value={badgeText}
              onChange={(e) => setBadgeText(e.target.value)}
            />
          </label>
        </div>
        <div>
          <button type="button" className="btn btn-primary btn-sm" onClick={addItem}>
            <Plus size={14} /> Add Banner
          </button>
        </div>
      </div>

      {/* Saved Banner Items */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>
          Saved Banners ({config.items.length})
        </div>
        {config.items.map((item) => {
          const isSelected = item.id === config.activeItemId;
          return (
            <div
              key={item.id}
              style={{
                padding: "10px",
                borderRadius: "10px",
                border: isSelected
                  ? "1px solid #38bdf8"
                  : "1px solid var(--border-subtle)",
                background: "var(--bg-input)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ fontWeight: 700, fontSize: "13px" }}>
                    {item.leftTitle}
                  </span>
                  {item.rightSubtext && (
                    <span style={{ fontSize: "12px", color: "#94a3b8" }}>
                      • {item.rightHeading} {item.rightSubtext}
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", gap: "6px" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${isSelected ? "btn-primary" : ""}`}
                    onClick={() => void onUpdateConfig({ activeItemId: item.id })}
                  >
                    {isSelected ? "Selected" : "Select"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-live"
                    onClick={async () => {
                      await onUpdateConfig({ activeItemId: item.id, visible: true });
                    }}
                  >
                    <Eye size={12} /> Show
                  </button>
                  {config.items.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => removeItem(item.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>

              <div className="form-grid-2">
                <label className="field-label">
                  Left Heading
                  <input
                    className="input"
                    value={item.leftTitle}
                    onChange={(e) => updateItem(item.id, { leftTitle: e.target.value })}
                  />
                </label>
                <label className="field-label">
                  Right Top Label
                  <input
                    className="input"
                    value={item.rightHeading}
                    onChange={(e) => updateItem(item.id, { rightHeading: e.target.value })}
                  />
                </label>
                <label className="field-label">
                  Right Number / Subtext
                  <input
                    className="input"
                    value={item.rightSubtext}
                    onChange={(e) => updateItem(item.id, { rightSubtext: e.target.value })}
                  />
                </label>
                <label className="field-label">
                  Center Logo
                  <select
                    className="select"
                    value={item.logoId}
                    onChange={(e) => updateItem(item.id, { logoId: e.target.value })}
                  >
                    {logos.map((logo) => (
                      <option key={logo.id} value={logo.id}>
                        {logo.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-label">
                  Optional Badge Text
                  <input
                    className="input"
                    value={item.badgeText}
                    onChange={(e) => updateItem(item.id, { badgeText: e.target.value })}
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>

      {/* Layout, Sizing & Typography */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>
          Layout, Position, Sizing &amp; Typography
        </div>

        <div className="form-grid-3">
          <label className="field-label">
            Banner Design
            <select
              className="select"
              value={config.layoutVariant}
              onChange={(e) =>
                void onUpdateConfig({ layoutVariant: e.target.value as BannerLayoutVariant })
              }
            >
              <option value="center_logo_solid">Center-Logo Broadcast Band</option>
              <option value="split_accent_band">Split Dual-Tone Band</option>
              <option value="floating_wide_card">Floating Wide Card</option>
              <option value="top_bar_ribbon">Top/Bottom Accent Ribbon</option>
            </select>
          </label>
          <label className="field-label">
            Entrance Animation
            <select
              className="select"
              value={config.animation}
              onChange={(e) =>
                void onUpdateConfig({ animation: e.target.value as BannerAnimation })
              }
            >
              <option value="slide_up">Slide Up</option>
              <option value="curtain_reveal">Center Curtain Reveal</option>
              <option value="wipe_left">Broadcast Wipe</option>
              <option value="elastic_pop">Elastic Bounce Pop</option>
              <option value="cinema_fade">Cinema Fade</option>
            </select>
          </label>
          <label className="field-label">
            Center Logo Shape
            <select
              className="select"
              value={config.logoShape}
              onChange={(e) =>
                void onUpdateConfig({
                  logoShape: e.target.value as LogoShape,
                  showLogo: e.target.value !== "none",
                })
              }
            >
              <option value="circle">Circle (Berachah Seal)</option>
              <option value="rounded_square">Rounded Square</option>
              <option value="none">Hide Logo</option>
            </select>
          </label>
        </div>

        <div className="form-grid-3">
          <label className="field-label">
            Height ({config.heightPx}px)
            <input
              type="range"
              min={90}
              max={420}
              step={4}
              value={config.heightPx}
              onChange={(e) => void onUpdateConfig({ heightPx: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Bottom Position ({config.bottomOffsetPx}px)
            <input
              type="range"
              min={-40}
              max={860}
              step={5}
              value={config.bottomOffsetPx}
              onChange={(e) =>
                void onUpdateConfig({ bottomOffsetPx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Side Margin ({config.horizontalMarginPx}px)
            <input
              type="range"
              min={0}
              max={520}
              step={4}
              value={config.horizontalMarginPx}
              onChange={(e) =>
                void onUpdateConfig({ horizontalMarginPx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Scale ({Math.round(config.scale * 100)}%)
            <input
              type="range"
              min={0.25}
              max={2.0}
              step={0.05}
              value={config.scale}
              onChange={(e) => void onUpdateConfig({ scale: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Logo Size ({config.logoSizePx}px)
            <input
              type="range"
              min={48}
              max={240}
              step={2}
              value={config.logoSizePx}
              onChange={(e) => void onUpdateConfig({ logoSizePx: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Horizontal Offset ({config.offsetX}px)
            <input
              type="range"
              min={-640}
              max={640}
              step={4}
              value={config.offsetX}
              onChange={(e) => void onUpdateConfig({ offsetX: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Left Title Size ({config.leftFontSizePx}px)
            <input
              type="range"
              min={24}
              max={124}
              step={2}
              value={config.leftFontSizePx}
              onChange={(e) =>
                void onUpdateConfig({ leftFontSizePx: Number(e.target.value) })
              }
            />
          </label>
          <label className="field-label">
            Right Top Size ({config.rightHeadingFontSizePx}px)
            <input
              type="range"
              min={18}
              max={100}
              step={2}
              value={config.rightHeadingFontSizePx}
              onChange={(e) =>
                void onUpdateConfig({
                  rightHeadingFontSizePx: Number(e.target.value),
                })
              }
            />
          </label>
          <label className="field-label">
            Right Phone Size ({config.rightSubtextFontSizePx}px)
            <input
              type="range"
              min={18}
              max={92}
              step={2}
              value={config.rightSubtextFontSizePx}
              onChange={(e) =>
                void onUpdateConfig({
                  rightSubtextFontSizePx: Number(e.target.value),
                })
              }
            />
          </label>
        </div>

        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", fontSize: "13px" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={config.showBadge}
              onChange={(e) => void onUpdateConfig({ showBadge: e.target.checked })}
            />
            Show Badge Above Left Title
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={config.showDividerLine}
              onChange={(e) =>
                void onUpdateConfig({ showDividerLine: e.target.checked })
              }
            />
            Show Center Divider Lines
          </label>
        </div>
      </div>

      <LayerStyleEditor
        title="Banner Colors, Solid/Gradient Fill, Border & Tamil Fonts"
        styleValue={config.style ?? DEFAULT_LAYER_STYLE_OVERRIDE}
        customFonts={customFonts}
        onChange={(patch: Partial<LayerStyleOverride>) =>
          void onUpdateConfig({
            style: { ...(config.style ?? DEFAULT_LAYER_STYLE_OVERRIDE), ...patch },
          })
        }
        onReset={() =>
          void onUpdateConfig({
            style: { ...(config.style ?? DEFAULT_LAYER_STYLE_OVERRIDE), useCustomColors: false },
          })
        }
        onSnapshotUpdated={onSnapshotUpdated}
      />
    </div>
  );
}
