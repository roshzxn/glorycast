import { useState } from "react";
import {
  formatBackendLabel,
  getBackendHistory,
  setBackendBaseUrl,
  testBackendConnection,
  validateBackendUrl,
  type BackendHealthResult,
} from "../lib/backend";

export function BackendConnectModal({
  currentBackendUrl,
  connected,
  onSwitched,
  onClose,
}: {
  currentBackendUrl: string;
  connected: boolean;
  onSwitched: (nextUrl: string) => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState(currentBackendUrl);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<BackendHealthResult | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const history = getBackendHistory();

  async function runTest(target = input) {
    setErrMsg(null);
    setTesting(true);
    try {
      const res = await testBackendConnection(target);
      setTestResult(res);
      if (!res.ok) {
        setErrMsg(res.error ?? "Connection test failed");
      }
      return res;
    } finally {
      setTesting(false);
    }
  }

  async function handleConnect(rawTarget = input) {
    setErrMsg(null);
    const validated = validateBackendUrl(rawTarget);
    if (!validated.ok) {
      setErrMsg(validated.error);
      return;
    }
    const nextUrl = setBackendBaseUrl(validated.url);
    onSwitched(nextUrl);
    onClose();
  }

  function handleUseLocal() {
    const nextUrl = setBackendBaseUrl("");
    onSwitched(nextUrl);
    onClose();
  }

  return (
    <div className="modal d-block show" tabIndex={-1} style={{ backgroundColor: "rgba(0,0,0,0.65)" }}>
      <div className="modal-dialog modal-md">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title d-flex align-items-center gap-2">
              <i className="bi-hdd-network text-primary" />
              <span>Connect to Backend PC</span>
            </h5>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
          </div>

          <div className="modal-body space-y-3">
            <div className="d-flex align-items-center justify-content-between p-2 rounded border border-secondary-subtle bg-body-tertiary small">
              <div>
                <div className="text-body-secondary">Active Backend</div>
                <div className="fw-semibold gc-tabular">
                  {currentBackendUrl || `${window.location.origin} (Local PC)`}
                </div>
              </div>
              <span className={`badge ${connected ? "text-bg-success" : "text-bg-warning"}`}>
                {connected ? "Connected" : "Connecting / Offline"}
              </span>
            </div>

            <div>
              <label htmlFor="gc-backend-url-input" className="form-label small fw-semibold mb-1">
                Target PC IP Address or URL
              </label>
              <div className="input-group input-group-sm">
                <input
                  id="gc-backend-url-input"
                  type="text"
                  className="form-control gc-tabular"
                  placeholder="e.g. 192.168.1.50 or http://192.168.1.50:50010"
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value);
                    setTestResult(null);
                    setErrMsg(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleConnect();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  disabled={testing}
                  onClick={() => void runTest()}
                >
                  {testing ? "Testing..." : "Test"}
                </button>
              </div>
              <div className="form-text small">
                Leave empty for Local PC, or enter another PC&apos;s LAN IP (defaults to port 50010).
              </div>
            </div>

            {errMsg && (
              <div className="alert alert-danger py-2 px-3 small mb-0">{errMsg}</div>
            )}

            {testResult?.ok && (
              <div className="alert alert-success py-2 px-3 small mb-0">
                <div className="fw-semibold">Reachable: {testResult.url}</div>
                {testResult.stats && (
                  <div className="gc-tabular">
                    {testResult.stats.bible_versions} Bible versions &middot;{" "}
                    {testResult.stats.songs.toLocaleString()} songs &middot;{" "}
                    {testResult.stats.chords.toLocaleString()} chords
                  </div>
                )}
              </div>
            )}

            {history.length > 0 && (
              <div>
                <div className="form-label small fw-semibold mb-1">Recent Backend PCs</div>
                <div className="d-flex flex-wrap gap-1.5">
                  {history.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={`btn btn-sm gc-tabular ${
                        currentBackendUrl === item ? "btn-primary" : "btn-outline-secondary"
                      }`}
                      onClick={() => {
                        setInput(item);
                        void handleConnect(item);
                      }}
                    >
                      {formatBackendLabel(item)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="modal-footer justify-content-between">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              disabled={!currentBackendUrl}
              onClick={handleUseLocal}
            >
              Use Local PC
            </button>
            <div className="d-flex gap-2">
              <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleConnect()}
              >
                Connect
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
