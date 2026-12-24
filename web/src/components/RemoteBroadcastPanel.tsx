import { useState } from "react";
import { apiJson } from "../broadcast/lib/api";
import { useStudioSocket } from "../broadcast/lib/useStudioSocket";
import { computeContactFrame } from "../broadcast/shared/timelines";

/**
 * Touch-friendly LAN controller panel for Berachah Broadcast Overlays
 * (Ticker, Lower-Third, Contact Card, Full-Width Banner, and Presets)
 * rendered inside `/remote`.
 */
export function RemoteBroadcastPanel() {
  const { snapshot, connected, serverOffsetMs, setSnapshot } = useStudioSocket();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [newTickerText, setNewTickerText] = useState("");

  async function runAction(fn: () => Promise<typeof snapshot>) {
    setErrorMsg(null);
    setBusy(true);
    try {
      const next = await fn();
      if (next) setSnapshot(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (!snapshot) {
    return (
      <div className="gc-elevated p-3 rounded text-center small text-body-secondary">
        Connecting to Broadcast Overlays...
      </div>
    );
  }

  const { state, presets = [] } = snapshot;
  const ltActiveId = state.lowerThird.activeItemId ?? state.lowerThird.items[0]?.id ?? "";
  const contactActiveId = state.contact.activeItemId ?? state.contact.items[0]?.id ?? "";
  const bannerActiveId = state.banner?.activeItemId ?? state.banner?.items[0]?.id ?? "";
  const contactFrame = computeContactFrame(
    state.contact.trigger,
    Date.now() + serverOffsetMs
  );

  return (
    <div className="d-flex flex-column gap-2">
      {/* Status + Panic Clear */}
      <div className="gc-elevated p-2 rounded d-flex align-items-center justify-content-between gap-2">
        <div className="d-flex align-items-center gap-2">
          <span className={`badge ${connected ? "text-bg-success" : "text-bg-warning"}`}>
            {connected ? "LIVE SYNC" : "OFFLINE"}
          </span>
          <span className="small text-body-secondary text-truncate" style={{ maxWidth: 160 }}>
            {presets.find((p) => p.id === state.activePresetId)?.name ?? state.activePresetId}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-danger btn-sm"
          style={{ minHeight: 36, touchAction: "manipulation" }}
          disabled={busy}
          onClick={() => void runAction(() => apiJson("/api/panic-clear", "POST"))}
        >
          <i className="bi-x-octagon me-1" />
          Clear All
        </button>
      </div>

      {errorMsg && (
        <div className="alert alert-danger py-1 px-2 small mb-0">{errorMsg}</div>
      )}

      {/* Bottom Ticker */}
      <div className="gc-elevated p-2 rounded">
        <div className="d-flex align-items-center justify-content-between mb-2">
          <span className="small fw-bold text-info">Bottom Ticker</span>
          <button
            type="button"
            className={`btn btn-sm ${state.ticker.visible ? "btn-success" : "btn-outline-secondary"}`}
            style={{ minHeight: 36, touchAction: "manipulation" }}
            disabled={busy}
            onClick={() => void runAction(() => apiJson("/api/ticker/toggle", "POST"))}
          >
            {state.ticker.visible ? "ON AIR" : "OFF"}
          </button>
        </div>

        <div className="d-flex flex-column gap-1 mb-2">
          {state.ticker.items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`btn btn-sm text-start d-flex justify-content-between align-items-center ${
                item.enabled ? "btn-outline-info" : "btn-outline-secondary"
              }`}
              style={{ minHeight: 36, touchAction: "manipulation" }}
              disabled={busy}
              onClick={() => {
                const nextItems = state.ticker.items.map((it) =>
                  it.id === item.id ? { ...it, enabled: !it.enabled } : it
                );
                void runAction(() =>
                  apiJson("/api/state", "PUT", {
                    ticker: { ...state.ticker, items: nextItems },
                  })
                );
              }}
            >
              <span className="text-truncate me-2">
                {item.label ? `${item.label}: ` : ""}
                {item.text}
              </span>
              <span className={`badge ${item.enabled ? "text-bg-info" : "text-bg-secondary"}`}>
                {item.enabled ? "ON" : "OFF"}
              </span>
            </button>
          ))}
        </div>

        <div className="input-group input-group-sm">
          <input
            type="text"
            className="form-control"
            placeholder="Quick ticker announcement..."
            value={newTickerText}
            onChange={(e) => setNewTickerText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newTickerText.trim()) {
                const text = newTickerText.trim();
                setNewTickerText("");
                void runAction(() =>
                  apiJson("/api/state", "PUT", {
                    ticker: {
                      ...state.ticker,
                      items: [
                        ...state.ticker.items,
                        { id: `t_${Date.now()}`, label: "Live", text, enabled: true },
                      ],
                    },
                  })
                );
              }
            }}
          />
          <button
            type="button"
            className="btn btn-primary"
            style={{ touchAction: "manipulation" }}
            disabled={busy || !newTickerText.trim()}
            onClick={() => {
              const text = newTickerText.trim();
              if (!text) return;
              setNewTickerText("");
              void runAction(() =>
                apiJson("/api/state", "PUT", {
                  ticker: {
                    ...state.ticker,
                    items: [
                      ...state.ticker.items,
                      { id: `t_${Date.now()}`, label: "Live", text, enabled: true },
                    ],
                  },
                })
              );
            }}
          >
            Add
          </button>
        </div>
      </div>

      {/* Name Lower-Third */}
      <div className="gc-elevated p-2 rounded">
        <div className="d-flex align-items-center justify-content-between mb-2">
          <span className="small fw-bold text-info">Speaker Lower-Third</span>
          <span className={`badge ${state.lowerThird.visible ? "text-bg-success" : "text-bg-secondary"}`}>
            {state.lowerThird.visible ? "VISIBLE" : "HIDDEN"}
          </span>
        </div>
        <select
          className="form-select form-select-sm mb-2"
          value={ltActiveId}
          onChange={(e) =>
            void runAction(() =>
              apiJson("/api/state", "PUT", {
                lowerThird: { ...state.lowerThird, activeItemId: e.target.value },
              })
            )
          }
        >
          {state.lowerThird.items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} {item.role ? `— ${item.role}` : ""}
            </option>
          ))}
        </select>
        <div className="d-flex gap-2">
          <button
            type="button"
            className="btn btn-success btn-sm flex-fill"
            style={{ minHeight: 38, touchAction: "manipulation" }}
            disabled={busy || !ltActiveId}
            onClick={() =>
              void runAction(() =>
                apiJson("/api/lower-third/show", "POST", { itemId: ltActiveId })
              )
            }
          >
            Show Name
          </button>
          <button
            type="button"
            className="btn btn-outline-danger btn-sm flex-fill"
            style={{ minHeight: 38, touchAction: "manipulation" }}
            disabled={busy}
            onClick={() => void runAction(() => apiJson("/api/lower-third/hide", "POST"))}
          >
            Hide Name
          </button>
        </div>
      </div>

      {/* Contact Card (No-Loop) */}
      <div className="gc-elevated p-2 rounded">
        <div className="d-flex align-items-center justify-content-between mb-2">
          <span className="small fw-bold text-info">Contact Card (No-Loop)</span>
          <span className={`badge ${contactFrame.visible ? "text-bg-warning" : "text-bg-secondary"}`}>
            {contactFrame.phase}
          </span>
        </div>
        <select
          className="form-select form-select-sm mb-2"
          value={contactActiveId}
          onChange={(e) =>
            void runAction(() =>
              apiJson("/api/state", "PUT", {
                contact: { ...state.contact, activeItemId: e.target.value },
              })
            )
          }
        >
          {state.contact.items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}: {item.numberText}
            </option>
          ))}
        </select>
        <div className="row g-1">
          <div className="col-6">
            <button
              type="button"
              className="btn btn-primary btn-sm w-100"
              style={{ minHeight: 38, touchAction: "manipulation" }}
              disabled={busy || !contactActiveId}
              onClick={() =>
                void runAction(() =>
                  apiJson("/api/contact/trigger", "POST", {
                    itemId: contactActiveId,
                    action: "play",
                  })
                )
              }
            >
              Play Once
            </button>
          </div>
          <div className="col-6">
            <button
              type="button"
              className="btn btn-outline-info btn-sm w-100"
              style={{ minHeight: 38, touchAction: "manipulation" }}
              disabled={busy || !contactActiveId}
              onClick={() =>
                void runAction(() =>
                  apiJson("/api/contact/trigger", "POST", {
                    itemId: contactActiveId,
                    action: "pin",
                  })
                )
              }
            >
              Pin Live
            </button>
          </div>
          <div className="col-6">
            <button
              type="button"
              className="btn btn-outline-warning btn-sm w-100"
              style={{ minHeight: 38, touchAction: "manipulation" }}
              disabled={busy}
              onClick={() =>
                void runAction(() =>
                  apiJson("/api/contact/trigger", "POST", {
                    action: contactFrame.phase === "PAUSED" ? "resume" : "pause",
                  })
                )
              }
            >
              {contactFrame.phase === "PAUSED" ? "Resume" : "Pause"}
            </button>
          </div>
          <div className="col-6">
            <button
              type="button"
              className="btn btn-outline-danger btn-sm w-100"
              style={{ minHeight: 38, touchAction: "manipulation" }}
              disabled={busy}
              onClick={() =>
                void runAction(() =>
                  apiJson("/api/contact/trigger", "POST", { action: "force_out" })
                )
              }
            >
              Force Out
            </button>
          </div>
        </div>
      </div>

      {/* Full-Width Banner */}
      {state.banner && (
        <div className="gc-elevated p-2 rounded">
          <div className="d-flex align-items-center justify-content-between mb-2">
            <span className="small fw-bold text-info">Full-Width Banner</span>
            <button
              type="button"
              className={`btn btn-sm ${state.banner.visible ? "btn-success" : "btn-outline-secondary"}`}
              style={{ minHeight: 36, touchAction: "manipulation" }}
              disabled={busy}
              onClick={() => void runAction(() => apiJson("/api/banner/toggle", "POST"))}
            >
              {state.banner.visible ? "ON AIR" : "OFF"}
            </button>
          </div>
          {state.banner.items.length > 0 && (
            <select
              className="form-select form-select-sm"
              value={bannerActiveId}
              onChange={(e) =>
                void runAction(() =>
                  apiJson("/api/state", "PUT", {
                    banner: { ...state.banner, activeItemId: e.target.value },
                  })
                )
              }
            >
              {state.banner.items.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.leftTitle} — {b.rightHeading}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Presets */}
      <div className="gc-elevated p-2 rounded">
        <div className="small fw-bold text-info mb-2">Theme Presets</div>
        <div className="d-flex flex-wrap gap-1">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`btn btn-sm ${
                state.activePresetId === p.id ? "btn-primary" : "btn-outline-secondary"
              }`}
              style={{ fontSize: "0.72rem", touchAction: "manipulation" }}
              disabled={busy}
              onClick={() =>
                void runAction(() =>
                  apiJson("/api/presets/apply", "POST", { presetId: p.id })
                )
              }
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
