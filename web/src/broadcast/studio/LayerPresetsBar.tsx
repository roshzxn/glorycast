import { useState } from "react";
import { Check, Download, Link2, Plus, Save, Sparkles, Trash2 } from "lucide-react";
import type {
  LayerPreset,
  LayerPresetKind,
  OverlayThemeStyle,
} from "../shared/types";

export interface LayerPresetControls {
  presets: LayerPreset[];
  activeLayerPresets?: Partial<Record<LayerPresetKind, string>>;
  onApplyLayerPreset: (preset: LayerPreset) => void | Promise<void>;
  onSaveLayerPreset: (
    layer: LayerPresetKind,
    name: string,
    description: string
  ) => Promise<void>;
  onUpdateLayerPreset: (
    id: string,
    name: string,
    description: string
  ) => Promise<void>;
  onDeleteLayerPreset: (id: string) => Promise<void>;
  onInheritGlobalTheme?: (layer: LayerPresetKind) => void | Promise<void>;
}

interface LayerPresetsBarProps {
  layer: LayerPresetKind;
  title: string;
  activePresetId?: string;
  presets: LayerPreset[];
  fallbackTheme: OverlayThemeStyle;
  onApply: (preset: LayerPreset) => void | Promise<void>;
  onSaveNew: (layer: LayerPresetKind, name: string, description: string) => Promise<void>;
  onUpdateCustom: (id: string, name: string, description: string) => Promise<void>;
  onDeleteCustom: (id: string) => Promise<void>;
  onInheritGlobalTheme?: (layer: LayerPresetKind) => void | Promise<void>;
}

function getPresetTag(preset: LayerPreset): string {
  const p = preset.patch as Record<string, any>;
  const st = (p.style ?? {}) as Record<string, any>;
  const fillKind =
    st.bgPrimary && st.bgSecondary && st.bgPrimary === st.bgSecondary
      ? "Solid"
      : "Gradient";
  if (preset.layer === "banner") {
    return `${fillKind} • ${p.heightPx ?? 210}px • ${String(p.layoutVariant ?? "center_logo_solid").replace(/_/g, " ")}`;
  }
  if (preset.layer === "ticker") {
    return `${fillKind} • ${p.heightPx ?? 62}px • ${String(p.entranceAnim ?? "slide_up").replace(/_/g, " ")}`;
  }
  if (preset.layer === "lowerThird") {
    return `${fillKind} • ${String(p.layoutVariant ?? "berachah_card").replace(/_/g, " ")}`;
  }
  return `${fillKind} • ${String(st.layoutVariant ?? "studio_card").replace(/_/g, " ")} • ${String(p.position ?? "bottom_right").replace(/_/g, " ")}`;
}

export function LayerPresetsBar({
  layer,
  title,
  activePresetId,
  presets,
  fallbackTheme,
  onApply,
  onSaveNew,
  onUpdateCustom,
  onDeleteCustom,
  onInheritGlobalTheme,
}: LayerPresetsBarProps) {
  const [showSave, setShowSave] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");

  const layerPresets = presets.filter((p) => p.layer === layer);
  const activePreset = layerPresets.find((p) => p.id === activePresetId);

  function handleExportLayerJson() {
    const customOnly = layerPresets.filter((p) => !p.isBuiltin);
    const payload = JSON.stringify(customOnly.length > 0 ? customOnly : layerPresets, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `berachah-${layer}-presets.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <Sparkles size={14} color="#38bdf8" />
            <span style={{ fontSize: "13px", fontWeight: 700 }}>{title}</span>
            {activePreset && (
              <span className="pill-badge pill-onair" style={{ fontSize: "10px", padding: "2px 7px" }}>
                {activePreset.name}
              </span>
            )}
          </div>
          <div style={{ fontSize: "11px", color: "var(--text-muted)", marginTop: "2px" }}>
            Independent from All-Layer Presets &amp; preserves your text items
          </div>
        </div>

        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {onInheritGlobalTheme && (
            <button
              type="button"
              className="btn btn-sm"
              title="Clear layer color override so this layer follows the All-Layer Preset"
              onClick={() => void onInheritGlobalTheme(layer)}
            >
              <Link2 size={12} /> Follow Theme
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            title="Export this layer's presets as JSON"
            onClick={handleExportLayerJson}
          >
            <Download size={12} /> Export
          </button>
          {activePreset && !activePreset.isBuiltin && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onUpdateCustom(
                  activePreset.id,
                  activePreset.name,
                  activePreset.description
                )
              }
            >
              <Save size={12} /> Update
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => setShowSave((v) => !v)}
          >
            <Plus size={12} /> Save Current
          </button>
        </div>
      </div>

      {showSave && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            padding: "10px",
            borderRadius: "10px",
            background: "var(--bg-input)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div className="form-grid-2">
            <label className="field-label">
              Preset Name
              <input
                className="input"
                placeholder={`e.g. Sunday ${layer === "ticker" ? "News Bar" : layer === "lowerThird" ? "Pastor Card" : "Prayer Line"}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="field-label">
              Description (optional)
              <input
                className="input"
                placeholder="Notes for this layer preset"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
              />
            </label>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "6px" }}>
            <button type="button" className="btn btn-sm" onClick={() => setShowSave(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!name.trim()}
              onClick={async () => {
                await onSaveNew(layer, name.trim(), desc.trim());
                setName("");
                setDesc("");
                setShowSave(false);
              }}
            >
              Save Layer Preset
            </button>
          </div>
        </div>
      )}

      <div className="preset-grid">
        {layerPresets.map((preset) => {
          const isSelected = preset.id === activePresetId;
          const st = (preset.patch.style ?? {}) as Partial<OverlayThemeStyle> & {
            useCustomColors?: boolean;
          };
          const useCustom = st.useCustomColors !== false;
          const bg1 = (useCustom ? st.bgPrimary : undefined) ?? fallbackTheme.bgPrimary;
          const bg2 = (useCustom ? st.bgSecondary : undefined) ?? fallbackTheme.bgSecondary;
          const ac1 = (useCustom ? st.accentPrimary : undefined) ?? fallbackTheme.accentPrimary;
          const ac2 = (useCustom ? st.accentSecondary : undefined) ?? fallbackTheme.accentSecondary;

          return (
            <div
              key={preset.id}
              className={`preset-card ${isSelected ? "selected" : ""}`}
              onClick={() => void onApply(preset)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  void onApply(preset);
                }
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                  <span
                    style={{
                      width: "12px",
                      height: "12px",
                      borderRadius: "4px",
                      flexShrink: 0,
                      background:
                        bg1 === bg2
                          ? bg1
                          : `linear-gradient(135deg, ${bg1}, ${bg2})`,
                      border: `1px solid ${ac2}`,
                    }}
                  />
                  <span style={{ fontWeight: 700, fontSize: "12.5px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {preset.name}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "4px", flexShrink: 0 }}>
                  {!preset.isBuiltin && (
                    <button
                      type="button"
                      className="obs-icon-btn"
                      title="Delete custom layer preset"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDeleteCustom(preset.id);
                      }}
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                  {isSelected && <Check size={14} color="#38bdf8" />}
                </div>
              </div>
              <div style={{ fontSize: "11px", color: "var(--text-muted)", lineHeight: 1.35 }}>
                {preset.description}
              </div>
              <div style={{ fontSize: "10px", color: "#7dd3fc", marginTop: "5px", textTransform: "capitalize" }}>
                {getPresetTag(preset)}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "4px", marginTop: "6px" }}>
                {[bg1, bg2, ac1, ac2].map((c, idx) => (
                  <span
                    key={idx}
                    style={{
                      width: "15px",
                      height: "5px",
                      borderRadius: "999px",
                      backgroundColor: c,
                    }}
                  />
                ))}
                <span style={{ marginLeft: "auto", fontSize: "10px", color: "var(--text-muted)" }}>
                  {preset.isBuiltin ? "Built-in" : "Custom"}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
