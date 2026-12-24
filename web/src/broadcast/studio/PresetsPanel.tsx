import { useState } from "react";
import { Check, Copy, Download, Layers, LayoutTemplate, Palette, PhoneCall, Plus, Save, Trash2, Type, Upload } from "lucide-react";
import type { LayerPresetKind, OverlayPreset, OverlayThemeStyle, StudioState } from "../shared/types";
import { FontSelector } from "./FontSelector";
import { LayerPresetsBar, type LayerPresetControls } from "./LayerPresetsBar";

interface PresetsPanelProps {
  state: StudioState;
  presets: OverlayPreset[];
  layerPresets?: LayerPresetControls;
  onApplyPreset: (presetId: string) => Promise<void>;
  onUpdateTheme: (patch: Partial<OverlayThemeStyle>) => Promise<void>;
  onSaveCustomPreset: (name: string, description: string) => Promise<void>;
  onUpdateCustomPreset: (id: string, name: string, description: string) => Promise<void>;
  onDeleteCustomPreset: (id: string) => Promise<void>;
  onImportPresets: (presets: OverlayPreset[]) => Promise<void>;
  onUploadFont: (family: string, filename: string, dataUrl: string) => Promise<void>;
  onDeleteFont: (id: string) => Promise<void>;
  onSnapshotUpdated?: (snapshot: any) => void;
}

export function PresetsPanel({
  state,
  presets,
  layerPresets,
  onApplyPreset,
  onUpdateTheme,
  onSaveCustomPreset,
  onUpdateCustomPreset,
  onDeleteCustomPreset,
  onImportPresets,
  onUploadFont,
  onDeleteFont,
  onSnapshotUpdated,
}: PresetsPanelProps) {
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [importJson, setImportJson] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [fontFamilyInput, setFontFamilyInput] = useState("");
  const [presetScope, setPresetScope] = useState<"global" | LayerPresetKind>("global");

  const customFontList = state.customFonts ?? [];

  function handleFontUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const guessedFamily =
      fontFamilyInput.trim() ||
      file.name.replace(/\.(ttf|otf|woff2?)$/i, "").replace(/[-_]+/g, " ");
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onUploadFont(guessedFamily, file.name, reader.result);
        setFontFamilyInput("");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  const activePreset = presets.find((p) => p.id === state.activePresetId);
  const t = state.theme;

  function handleExportPresetsJson() {
    const customOnly = presets.filter((p) => !p.isBuiltin);
    const payload = JSON.stringify(customOnly.length > 0 ? customOnly : presets, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "berachah-obs-presets.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportSubmit() {
    const parsed = JSON.parse(importJson);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    await onImportPresets(list);
    setImportJson("");
    setShowImport(false);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: "15px", fontWeight: 700 }}>Broadcast &amp; Per-Layer Presets</div>
          <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
            Switch global themes or apply separate presets independently for Ticker, Lower-Third, and Contact
          </div>
        </div>
        <div style={{ display: "flex", gap: "6px" }}>
          <button className="btn btn-sm" type="button" onClick={handleExportPresetsJson}>
            <Download size={14} /> Export JSON
          </button>
          <button className="btn btn-sm" type="button" onClick={() => setShowImport((v) => !v)}>
            <Upload size={14} /> Import
          </button>
        </div>
      </div>

      {/* Scope Switcher: Global Theme vs Separate Layer Presets */}
      {layerPresets && (
        <div className="tab-strip">
          <button
            type="button"
            className={`tab-btn ${presetScope === "global" ? "active" : ""}`}
            onClick={() => setPresetScope("global")}
          >
            <Palette size={13} /> All Layers (Theme)
          </button>
          <button
            type="button"
            className={`tab-btn ${presetScope === "ticker" ? "active" : ""}`}
            onClick={() => setPresetScope("ticker")}
          >
            <Type size={13} /> Ticker Presets
          </button>
          <button
            type="button"
            className={`tab-btn ${presetScope === "lowerThird" ? "active" : ""}`}
            onClick={() => setPresetScope("lowerThird")}
          >
            <Layers size={13} /> Lower-Third Presets
          </button>
          <button
            type="button"
            className={`tab-btn ${presetScope === "contact" ? "active" : ""}`}
            onClick={() => setPresetScope("contact")}
          >
            <PhoneCall size={13} /> Contact Presets
          </button>
          <button
            type="button"
            className={`tab-btn ${presetScope === "banner" ? "active" : ""}`}
            onClick={() => setPresetScope("banner")}
          >
            <LayoutTemplate size={13} /> Full Banner Presets
          </button>
        </div>
      )}

      {presetScope !== "global" && layerPresets && (
        <LayerPresetsBar
          layer={presetScope}
          title={
            presetScope === "ticker"
              ? "Bottom Ticker Presets (Separate)"
              : presetScope === "lowerThird"
                ? "Lower-Third / Name Presets (Separate)"
                : presetScope === "banner"
                  ? "Full-Width Banner Presets (Separate)"
                  : "Contact Card Presets (Separate)"
          }
          activePresetId={layerPresets.activeLayerPresets?.[presetScope]}
          presets={layerPresets.presets}
          fallbackTheme={state.theme}
          onApply={layerPresets.onApplyLayerPreset}
          onSaveNew={layerPresets.onSaveLayerPreset}
          onUpdateCustom={layerPresets.onUpdateLayerPreset}
          onDeleteCustom={layerPresets.onDeleteLayerPreset}
          onInheritGlobalTheme={layerPresets.onInheritGlobalTheme}
        />
      )}

      {presetScope === "global" && (
        <>

      {showImport && (
        <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <textarea
            className="textarea"
            rows={4}
            placeholder='Paste exported presets JSON array or single preset object...'
            value={importJson}
            onChange={(e) => setImportJson(e.target.value)}
          />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
            <button className="btn btn-sm" type="button" onClick={() => setShowImport(false)}>
              Cancel
            </button>
            <button className="btn btn-primary btn-sm" type="button" onClick={handleImportSubmit}>
              Import Presets
            </button>
          </div>
        </div>
      )}

      <div className="preset-grid">
        {presets.map((preset) => {
          const isSelected = preset.id === state.activePresetId;
          return (
            <div
              key={preset.id}
              className={`preset-card ${isSelected ? "selected" : ""}`}
              onClick={() => onApplyPreset(preset.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") onApplyPreset(preset.id);
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <span
                    style={{
                      width: "14px",
                      height: "14px",
                      borderRadius: "4px",
                      background: `linear-gradient(135deg, ${preset.theme.bgPrimary}, ${preset.theme.accentPrimary})`,
                      border: `1px solid ${preset.theme.accentSecondary}`,
                    }}
                  />
                  <span style={{ fontWeight: 700, fontSize: "13px" }}>{preset.name}</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  {!preset.isBuiltin && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "3px 6px" }}
                      title="Delete custom preset"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCustomPreset(preset.id);
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                  {isSelected && <Check size={15} color="#38bdf8" />}
                </div>
              </div>
              <div style={{ fontSize: "11px", color: "var(--text-muted)", lineHeight: 1.35 }}>
                {preset.description}
              </div>
              <div style={{ display: "flex", gap: "4px", marginTop: "8px" }}>
                {[
                  preset.theme.bgPrimary,
                  preset.theme.bgSecondary,
                  preset.theme.accentPrimary,
                  preset.theme.accentSecondary,
                  preset.theme.badgeBg,
                ].map((c, idx) => (
                  <span
                    key={idx}
                    style={{
                      width: "18px",
                      height: "6px",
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

      {/* Save / Update Custom Preset */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>
          Save Current Style as Custom Preset
        </div>
        <div className="form-grid-2">
          <label className="field-label">
            Preset Name
            <input
              className="input"
              placeholder="e.g. Sunday Night Tamil"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </label>
          <label className="field-label">
            Description (optional)
            <input
              className="input"
              placeholder="Navy glass with gold accent"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
          </label>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!newName.trim()}
            onClick={async () => {
              await onSaveCustomPreset(newName.trim(), newDesc.trim());
              setNewName("");
              setNewDesc("");
            }}
          >
            <Plus size={14} /> Save New Preset
          </button>
          {activePreset && !activePreset.isBuiltin && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onUpdateCustomPreset(
                  activePreset.id,
                  activePreset.name,
                  activePreset.description
                )
              }
            >
              <Save size={14} /> Update "{activePreset.name}"
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setNewName(`${activePreset?.name ?? "Custom"} Copy`);
              setNewDesc(activePreset?.description ?? "");
            }}
          >
            <Copy size={14} /> Prefill Duplicate
          </button>
        </div>
      </div>

      {/* Custom Style Editor */}
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <div style={{ fontSize: "13px", fontWeight: 700 }}>
          Live Colors, Glass & Typography Customizer
        </div>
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
                  value={t[key]}
                  onChange={(e) => onUpdateTheme({ [key]: e.target.value })}
                  style={{
                    width: "34px",
                    height: "30px",
                    padding: 0,
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "6px",
                    background: "transparent",
                    cursor: "pointer",
                  }}
                />
                <input
                  className="input"
                  value={t[key]}
                  onChange={(e) => onUpdateTheme({ [key]: e.target.value })}
                />
              </div>
            </label>
          ))}
        </div>

        <div className="form-grid-3">
          <label className="field-label">
            Card Opacity ({Math.round(t.bgOpacity * 100)}%)
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.02}
              value={t.bgOpacity}
              onChange={(e) => onUpdateTheme({ bgOpacity: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Backdrop Blur ({t.backdropBlurPx}px)
            <input
              type="range"
              min={0}
              max={32}
              step={1}
              value={t.backdropBlurPx}
              onChange={(e) => onUpdateTheme({ backdropBlurPx: Number(e.target.value) })}
            />
          </label>
          <label className="field-label">
            Corner Radius ({t.borderRadiusPx}px)
            <input
              type="range"
              min={0}
              max={32}
              step={1}
              value={t.borderRadiusPx}
              onChange={(e) => onUpdateTheme({ borderRadiusPx: Number(e.target.value) })}
            />
          </label>
        </div>

        <div className="form-grid-2">
          <FontSelector
            label="English / Display Font"
            value={t.primaryFont}
            emptyLabel="Default (Inter Display)"
            customFonts={customFontList}
            onChange={(primaryFont) =>
              onUpdateTheme({ primaryFont: primaryFont || "Inter Display" })
            }
            onSnapshotUpdated={onSnapshotUpdated}
          />
          <FontSelector
            label="Tamil Font"
            value={t.tamilFont}
            emptyLabel="Default (Mukta Malar)"
            customFonts={customFontList}
            onChange={(tamilFont) =>
              onUpdateTheme({ tamilFont: tamilFont || "Mukta Malar" })
            }
            onSnapshotUpdated={onSnapshotUpdated}
          />
        </div>

        {/* Custom Fonts Uploader & Manager */}
        <div
          style={{
            padding: "12px",
            borderRadius: "10px",
            background: "var(--bg-input)",
            border: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <div style={{ fontSize: "12px", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
              <Type size={14} /> Custom Fonts (.ttf / .otf / .woff / .woff2)
            </div>
            <label className="btn btn-primary btn-sm" style={{ cursor: "pointer" }}>
              <Upload size={13} /> Upload Font File
              <input
                type="file"
                accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
                style={{ display: "none" }}
                onChange={handleFontUpload}
              />
            </label>
          </div>
          <input
            className="input"
            placeholder="Optional Font Family Name before upload (defaults to filename)"
            value={fontFamilyInput}
            onChange={(e) => setFontFamilyInput(e.target.value)}
          />
          {customFontList.length === 0 ? (
            <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>
              Bundled fonts include Inter, Lato, Mukta Malar, Noto Sans/Serif Tamil, Pavanam, Meera Inimai & Lohit Tamil Classical. Upload your own fonts here to sync live to OBS.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {customFontList.map((cf) => (
                <div
                  key={cf.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    padding: "8px 10px",
                    borderRadius: "8px",
                    background: "var(--bg-card)",
                    border: "1px solid var(--border-subtle)",
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "13px", fontWeight: 700, fontFamily: `"${cf.family}", sans-serif` }}>
                      {cf.family} — Berachah • பெராக்கா +91 93444
                    </div>
                    <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                      {cf.filename} ({cf.format})
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onUpdateTheme({ primaryFont: cf.family })}
                    >
                      Use English
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onUpdateTheme({ tamilFont: cf.family })}
                    >
                      Use Tamil
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onDeleteFont(cf.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", fontSize: "13px" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={t.accentGlow}
              onChange={(e) => onUpdateTheme({ accentGlow: e.target.checked })}
            />
            Accent Aura Glow
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={t.enableSheen}
              onChange={(e) => onUpdateTheme({ enableSheen: e.target.checked })}
            />
            Specular Glass Sheen
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={t.textShadow}
              onChange={(e) => onUpdateTheme({ textShadow: e.target.checked })}
            />
            Text Shadow
          </label>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
