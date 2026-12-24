import type { ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { DEFAULT_LAYER_STYLE_OVERRIDE } from "../shared/presets";
import type { FontAsset, LayerStyleOverride } from "../shared/types";
import { FontSelector } from "./FontSelector";

interface LayerStyleEditorProps {
  title: string;
  styleValue: Partial<LayerStyleOverride> | undefined;
  customFonts: FontAsset[];
  onChange: (patch: Partial<LayerStyleOverride>) => void;
  onReset?: () => void;
  onSnapshotUpdated?: (snapshot: any) => void;
  extraColors?: ReactNode;
}

/**
 * Shared per-layer customizer reused across Bottom Ticker, Lower-Third, and Contact tabs.
 * Allows overriding fonts, colors, opacity, blur, borders, radius, and glow/sheen per layer.
 */
export function LayerStyleEditor({
  title,
  styleValue,
  customFonts,
  onChange,
  onReset,
  onSnapshotUpdated,
  extraColors,
}: LayerStyleEditorProps) {
  const s: LayerStyleOverride = {
    ...DEFAULT_LAYER_STYLE_OVERRIDE,
    ...(styleValue ?? {}),
  };

  return (
    <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>{title}</div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => (onReset ? onReset() : onChange(DEFAULT_LAYER_STYLE_OVERRIDE))}
        >
          <RotateCcw size={12} /> Reset Layer Style
        </button>
      </div>

      {/* Per-layer Fonts & Corner Radius (work even while inheriting preset colors) */}
      <div className="form-grid-3">
        <FontSelector
          label="Layer English Font"
          value={s.fontFamily}
          emptyLabel="Inherit Active Preset"
          customFonts={customFonts}
          onChange={(fontFamily) => onChange({ fontFamily })}
          onSnapshotUpdated={onSnapshotUpdated}
        />
        <FontSelector
          label="Layer Tamil Font"
          value={s.tamilFontFamily}
          emptyLabel="Inherit Active Preset"
          customFonts={customFonts}
          onChange={(tamilFontFamily) => onChange({ tamilFontFamily })}
          onSnapshotUpdated={onSnapshotUpdated}
        />
        <label className="field-label">
          Corner Radius (
          {s.borderRadiusPx < 0
            ? "Preset"
            : s.borderRadiusPx >= 100
              ? "Full Pill"
              : `${s.borderRadiusPx}px`}
          )
          <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
            <input
              type="range"
              min={-1}
              max={48}
              step={1}
              value={Math.min(48, s.borderRadiusPx)}
              onChange={(e) => onChange({ borderRadiusPx: Number(e.target.value) })}
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className={`btn btn-sm ${s.borderRadiusPx >= 100 ? "btn-primary" : ""}`}
              onClick={() =>
                onChange({ borderRadiusPx: s.borderRadiusPx >= 100 ? -1 : 999 })
              }
            >
              Pill
            </button>
          </div>
        </label>
      </div>

      <label
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          fontSize: "13px",
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={s.useCustomColors}
          onChange={(e) => onChange({ useCustomColors: e.target.checked })}
        />
        Override Active Preset Colors, Glass Blur & Borders for This Layer
      </label>

      {s.useCustomColors && (
        <>
          <div className="form-grid-3">
            {(
              [
                ["bgPrimary", "Card Primary"],
                ["bgSecondary", "Card Secondary"],
                ["accentPrimary", "Accent Spine"],
                ["accentSecondary", "Highlight Gold/Cyan"],
                ["badgeBg", "Badge Fill"],
                ["badgeText", "Badge Text"],
                ["textPrimary", "Main Text"],
                ["textSecondary", "Subtitle Text"],
                ["borderColor", "Border Tint"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="field-label">
                {label}
                <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                  <input
                    type="color"
                    value={s[key]}
                    onChange={(e) => onChange({ [key]: e.target.value })}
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
                    value={s[key]}
                    onChange={(e) => onChange({ [key]: e.target.value })}
                  />
                </div>
              </label>
            ))}
          </div>

          {extraColors}

          <div className="form-grid-3">
            <label className="field-label">
              Opacity ({Math.round(s.bgOpacity * 100)}%)
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.02}
                value={s.bgOpacity}
                onChange={(e) => onChange({ bgOpacity: Number(e.target.value) })}
              />
            </label>
            <label className="field-label">
              Glass Blur ({s.backdropBlurPx}px)
              <input
                type="range"
                min={0}
                max={32}
                step={1}
                value={s.backdropBlurPx}
                onChange={(e) =>
                  onChange({ backdropBlurPx: Number(e.target.value) })
                }
              />
            </label>
            <label className="field-label">
              Border Width ({s.borderWidthPx}px)
              <input
                type="range"
                min={0}
                max={6}
                step={1}
                value={s.borderWidthPx}
                onChange={(e) => onChange({ borderWidthPx: Number(e.target.value) })}
              />
            </label>
          </div>

          <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", fontSize: "13px" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={s.accentGlow}
                onChange={(e) => onChange({ accentGlow: e.target.checked })}
              />
              Accent Glow
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={s.enableSheen}
                onChange={(e) => onChange({ enableSheen: e.target.checked })}
              />
              Specular Sheen
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={s.textShadow}
                onChange={(e) => onChange({ textShadow: e.target.checked })}
              />
              Text Shadow
            </label>
          </div>
        </>
      )}
    </div>
  );
}
