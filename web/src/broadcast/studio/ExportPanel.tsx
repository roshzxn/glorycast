import { useState } from "react";
import { Check, Copy, Download, Film, Monitor } from "lucide-react";
import { apiJson, resolveBroadcastApiUrl } from "../lib/api";

interface ExportPanelProps {
  urls: { localBase: string; lanBase: string };
  activePresetId: string;
}

export function ExportPanel({ urls, activePresetId }: ExportPanelProps) {
  const [useLan, setUseLan] = useState(false);
  const [greenBg, setGreenBg] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [renderStatus, setRenderStatus] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);

  const base = useLan ? urls.lanBase : urls.localBase;
  const suffix = greenBg ? "?bg=green" : "";

  const obsRoutes = [
    {
      label: "Master Combined Overlay (Auto-Spaced)",
      desc: "All 3 layers in one 1920x1080 Browser Source",
      url: `${base}/overlay${suffix}`,
    },
    {
      label: "Bottom Scrolling Ticker Only",
      desc: "Independent Browser Source for custom bottom marquee",
      url: `${base}/overlay/ticker${suffix}`,
    },
    {
      label: "Name Lower-Third + Logo Only",
      desc: "Independent Browser Source for speaker/singer names",
      url: `${base}/overlay/lower-third${suffix}`,
    },
    {
      label: "Contact No. (No-Loop) Only",
      desc: "Independent Browser Source for play-once contact animation",
      url: `${base}/overlay/contact${suffix}`,
    },
    {
      label: "Full-Width Center-Logo Banner Only",
      desc: "Independent Browser Source for full-width Tamil/English prayer & contact banner",
      url: `${base}/overlay/banner${suffix}`,
    },
  ];

  async function copyUrl(url: string) {
    await navigator.clipboard.writeText(url);
    setCopiedUrl(url);
    window.setTimeout(() => setCopiedUrl(null), 1800);
  }

  async function handleDownloadHtml() {
    const res = await fetch(resolveBroadcastApiUrl("/api/export/html"), { method: "POST" });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `berachah-overlay-${activePresetId}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleRenderWebm(mode: "contact" | "lower-third") {
    setRendering(true);
    setRenderStatus(`Starting transparent VP9 WebM render for ${mode}...`);
    try {
      const job = await apiJson<{
        id: string;
        status: string;
        outputPath: string;
      }>("/api/export/webm", "POST", { mode });

      for (let i = 0; i < 180; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const status = await apiJson<{
          status: "running" | "done" | "error";
          outputPath: string;
          error?: string;
        }>(`/api/export/webm/${job.id}`);
        if (status.status === "done") {
          setRenderStatus(`Exported transparent WebM to: ${status.outputPath}`);
          setRendering(false);
          return;
        }
        if (status.status === "error") {
          setRenderStatus(`Export failed: ${status.error}`);
          setRendering(false);
          return;
        }
      }
      setRenderStatus("Render still running in background.");
    } catch (err) {
      setRenderStatus(
        `Export error: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setRendering(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <div>
            <div style={{ fontSize: "14px", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
              <Monitor size={16} /> OBS Browser Source URLs
            </div>
            <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
              In OBS: Add Source → Browser → Width 1920, Height 1080 → Uncheck "Shutdown source when not visible"
            </div>
          </div>
          <div style={{ display: "flex", gap: "12px", fontSize: "12px" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={useLan}
                onChange={(e) => setUseLan(e.target.checked)}
              />
              LAN IP
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: "5px", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={greenBg}
                onChange={(e) => setGreenBg(e.target.checked)}
              />
              Chroma Green
            </label>
          </div>
        </div>

        {obsRoutes.map((route) => (
          <div
            key={route.url}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
              padding: "10px",
              borderRadius: "10px",
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "13px", fontWeight: 700 }}>{route.label}</div>
              <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>{route.desc}</div>
              <div
                style={{
                  fontSize: "12px",
                  color: "#7dd3fc",
                  fontFamily: "monospace",
                  marginTop: "3px",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {route.url}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => copyUrl(route.url)}
            >
              {copiedUrl === route.url ? <Check size={13} color="#34d399" /> : <Copy size={13} />}
              {copiedUrl === route.url ? "Copied" : "Copy"}
            </button>
          </div>
        ))}
      </div>

      <div className="card-box" style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ fontSize: "14px", fontWeight: 700 }}>
          Standalone Offline Exports (HTML & Transparent WebM)
        </div>
        <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
          Export a single-file local HTML overlay (with embedded logo) or render a 60fps VP9 transparent `.webm` video file directly into `/home/bca/Videos/`.
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary" onClick={handleDownloadHtml}>
            <Download size={15} /> Download Standalone HTML
          </button>
          <button
            type="button"
            className="btn btn-gold"
            disabled={rendering}
            onClick={() => handleRenderWebm("contact")}
          >
            <Film size={15} /> Export Contact No. (.webm Alpha)
          </button>
          <button
            type="button"
            className="btn"
            disabled={rendering}
            onClick={() => handleRenderWebm("lower-third")}
          >
            <Film size={15} /> Export Lower-Third (.webm Alpha)
          </button>
        </div>
        {renderStatus && (
          <div
            style={{
              padding: "9px 12px",
              borderRadius: "8px",
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              fontSize: "12px",
              color: "#e2e8f0",
            }}
          >
            {renderStatus}
          </div>
        )}
      </div>
    </div>
  );
}
