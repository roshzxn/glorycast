import { useState, type ChangeEvent } from "react";
import { Download, RefreshCw, Upload } from "lucide-react";
import { AVAILABLE_FONTS } from "../shared/presets";
import { useLocalFonts } from "../lib/useLocalFonts";
import type { FontAsset } from "../shared/types";

interface FontSelectorProps {
  label: string;
  value: string;
  emptyLabel: string;
  customFonts: FontAsset[];
  onChange: (family: string) => void;
  onSnapshotUpdated?: (snapshot: any) => void;
}

/**
 * Unified font selector showing Bundled, Uploaded, and locally installed OS fonts
 * (with Scan button, 1-click Embed for LAN/HTML export, and direct custom input).
 */
export function FontSelector({
  label,
  value,
  emptyLabel,
  customFonts,
  onChange,
  onSnapshotUpdated,
}: FontSelectorProps) {
  const { localFonts, scanning, refresh, importLocalFont, uploadFontFile } =
    useLocalFonts();
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [manualMode, setManualMode] = useState(false);

  const uploadedNames = new Set(customFonts.map((f) => f.family));
  const bundledNames = new Set(AVAILABLE_FONTS);
  const userInstalled = localFonts.filter(
    (f) => f.isUserFont && !uploadedNames.has(f.family) && !bundledNames.has(f.family)
  );
  const systemInstalled = localFonts.filter(
    (f) => !f.isUserFont && !uploadedNames.has(f.family) && !bundledNames.has(f.family)
  );

  const matchedLocal = value
    ? localFonts.find((f) => f.family === value && f.hasFile)
    : undefined;
  const canEmbedLocal =
    Boolean(matchedLocal) && !uploadedNames.has(value) && !bundledNames.has(value);

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const guessedFamily = file.name
      .replace(/\.(ttf|otf|woff2?)$/i, "")
      .replace(/[-_]+/g, " ");
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== "string") return;
      setBusyMsg("Uploading...");
      try {
        const snap = await uploadFontFile(guessedFamily, file.name, reader.result);
        onSnapshotUpdated?.(snap);
        onChange(guessedFamily);
        setBusyMsg(null);
      } catch {
        setBusyMsg("Upload failed");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  async function handleEmbedLocal() {
    if (!value) return;
    setBusyMsg("Embedding...");
    try {
      const snap = await importLocalFont(value);
      onSnapshotUpdated?.(snap);
      setBusyMsg("Embedded!");
      window.setTimeout(() => setBusyMsg(null), 1500);
    } catch {
      setBusyMsg("Could not embed");
    }
  }

  return (
    <div className="field-label" style={{ gap: "5px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
        <span>{label}</span>
        <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: "2px 6px", fontSize: "10px" }}
            title="Scan newly installed fonts from your computer"
            onClick={() => void refresh()}
          >
            <RefreshCw size={10} className={scanning ? "spin" : ""} /> Scan
          </button>
          <label
            className="btn btn-sm"
            style={{ padding: "2px 6px", fontSize: "10px", cursor: "pointer" }}
            title="Upload local .ttf / .otf / .woff2 font file"
          >
            <Upload size={10} /> File
            <input
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              style={{ display: "none" }}
              onChange={handleFileUpload}
            />
          </label>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: "2px 6px", fontSize: "10px" }}
            onClick={() => setManualMode((v) => !v)}
          >
            {manualMode ? "List" : "Type"}
          </button>
        </div>
      </div>

      {manualMode ? (
        <input
          className="input"
          placeholder="Type any installed font family name..."
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <select
          className="select"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{emptyLabel}</option>
          {customFonts.length > 0 && (
            <optgroup label="Uploaded / Embedded Fonts">
              {customFonts.map((f) => (
                <option key={`up-${f.id}`} value={f.family}>
                  ★ {f.family}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Bundled Studio Fonts">
            {AVAILABLE_FONTS.map((f) => (
              <option key={`b-${f}`} value={f}>
                {f}
              </option>
            ))}
          </optgroup>
          {userInstalled.length > 0 && (
            <optgroup label="Your Installed Local Fonts (~/.local/share/fonts)">
              {userInstalled.map((f) => (
                <option key={`u-${f.family}`} value={f.family}>
                  {f.family}
                </option>
              ))}
            </optgroup>
          )}
          {systemInstalled.length > 0 && (
            <optgroup label={`System Installed Fonts (${systemInstalled.length})`}>
              {systemInstalled.map((f) => (
                <option key={`s-${f.family}`} value={f.family}>
                  {f.family}
                </option>
              ))}
            </optgroup>
          )}
          {value &&
            !uploadedNames.has(value) &&
            !bundledNames.has(value) &&
            !localFonts.some((f) => f.family === value) && (
              <option value={value}>{value} (Custom)</option>
            )}
        </select>
      )}

      {(canEmbedLocal || busyMsg) && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
          <span style={{ fontSize: "10px", color: "var(--text-muted)" }}>
            {busyMsg ?? "Local OS font (works in local OBS; embed for LAN/HTML export)"}
          </span>
          {canEmbedLocal && !busyMsg && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "2px 7px", fontSize: "10px" }}
              onClick={() => void handleEmbedLocal()}
            >
              <Download size={10} /> Embed
            </button>
          )}
        </div>
      )}
    </div>
  );
}
