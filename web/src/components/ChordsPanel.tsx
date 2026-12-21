import React, { useEffect, useState } from "react";
import { apiGet, apiJson } from "../lib/api";
import { resolveBackendUrl } from "../lib/backend";
import { extractChordDiagramFiles, parseChordLines } from "../lib/chords";
import type { ChordRecord, SongRecord } from "../types";

export function ChordsModal({
  activeSong,
  onClose,
}: {
  activeSong: SongRecord | null;
  onClose: () => void;
}) {
  const [chordsList, setChordsList] = useState<ChordRecord[]>([]);
  const [selected, setSelected] = useState<ChordRecord | null>(null);
  const [steps, setSteps] = useState(0);
  const [nns, setNns] = useState(false);
  const [rightTab, setRightTab] = useState<"details" | "piano" | "guitar">("details");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ChordRecord | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    loadChords();
  }, [activeSong?.id, activeSong?.name, activeSong?.subcat]);

  async function loadChords() {
    try {
      const qs = new URLSearchParams();
      if (activeSong?.subcat) qs.set("songnum", activeSong.subcat);
      if (activeSong?.name) qs.set("title", activeSong.name);
      const list = await apiGet<ChordRecord[]>(`/api/chords?${qs.toString()}`);
      setChordsList(list);
      setSelected(list[0] ?? null);
      setSteps(0);
      setEditing(false);
    } catch {
      // Ignore error
    }
  }

  function startNewChord() {
    setDraft({
      id: 0,
      title: activeSong?.name || "New Chord Chart",
      lyrics: activeSong?.lyrics || "",
      chords: "[C]Praise the Lord\n[G]All the earth",
      key: activeSong?.key || "C",
      chordsby: "",
      timestamp: "",
      bpm: 120,
      notes: "",
      timesignature: "4/4",
      rhythm: "",
      complexity: "Simple",
      tags: activeSong?.tags || "",
      rating: 0,
      original: true,
      usagecount: 0,
      category: activeSong?.category || "Worship",
      additional: "",
      songnum: activeSong?.subcat || "",
    });
    setEditing(true);
  }

  async function saveChordDraft() {
    if (!draft) return;
    const res = await apiJson<{ id: number }>("/api/chords", "POST", draft);
    setMsg(`Saved chord #${res.id}`);
    setEditing(false);
    await loadChords();
  }

  async function removeChord(id: number) {
    await apiJson(`/api/chords/${id}`, "DELETE");
    setMsg("Chord deleted");
    await loadChords();
  }

  async function pushToStage() {
    if (!selected) return;
    await apiJson("/api/stage/transpose", "POST", {
      steps,
      base_chords: selected.chords,
    });
    setMsg(`Sent transposed (${steps >= 0 ? `+${steps}` : steps}) chords to Stageview`);
  }

  async function importChords(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await apiJson<{ imported: number }>("/api/chords/import", "POST", { text });
    setMsg(`Imported ${res.imported} chord sheets`);
    await loadChords();
    e.target.value = "";
  }

  const lines = selected
    ? parseChordLines(selected.chords, steps, nns ? selected.key || "C" : undefined)
    : [];
  const diagrams = selected ? extractChordDiagramFiles(selected.chords, steps) : [];

  return (
    <div className="modal d-block show" tabIndex={-1} style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
      <div className="modal-dialog modal-xl modal-dialog-scrollable">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">Chords</h5>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
          </div>

          <div className="modal-body">
            <div className="container-fluid">
              {msg && <div className="alert alert-success py-1 px-2 small">{msg}</div>}

              <div className="row g-3 mb-2">
                <div className="col-md-7">
                  <div className="row align-items-center">
                    <label htmlFor="ch-title" className="col-sm-2 col-form-label col-form-label-sm">Title</label>
                    <div className="col-sm-10">
                      <input
                        id="ch-title"
                        type="text"
                        className="form-control form-control-sm"
                        value={editing ? draft?.title || "" : selected?.title || activeSong?.name || ""}
                        disabled={!editing}
                        onChange={(e) => draft && setDraft({ ...draft, title: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
                <div className="col-md-5">
                  <div className="row align-items-center">
                    <label htmlFor="ch-author" className="col-sm-5 col-form-label col-form-label-sm">Chords Author</label>
                    <div className="col-sm-7">
                      <input
                        id="ch-author"
                        type="text"
                        className="form-control form-control-sm"
                        value={editing ? draft?.chordsby || "" : selected?.chordsby || ""}
                        disabled={!editing}
                        onChange={(e) => draft && setDraft({ ...draft, chordsby: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {chordsList.length > 1 && !editing && (
                <div className="row g-2 mb-3 align-items-center">
                  <div className="col-auto">
                    <label htmlFor="ch-version" className="col-form-label col-form-label-sm fw-semibold">Version:</label>
                  </div>
                  <div className="col-md-4">
                    <select
                      id="ch-version"
                      className="form-select form-select-sm"
                      value={selected?.id ?? ""}
                      onChange={(e) =>
                        setSelected(chordsList.find((c) => c.id === Number(e.target.value)) ?? null)
                      }
                    >
                      {chordsList.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({c.key || "-"})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="row g-4">
                {/* LEFT COLUMN: Chord Sheet */}
                <div className="col-md-6">
                  {editing && draft ? (
                    <textarea
                      id="ch-editor-text"
                      aria-label="Chord Sheet Editor"
                      className="form-control form-control-sm font-monospace"
                      rows={15}
                      value={draft.chords}
                      onChange={(e) => setDraft({ ...draft, chords: e.target.value })}
                      placeholder="Enter chords using [Chord] notation inline with lyrics."
                    />
                  ) : (
                    <div
                      className="gc-panel p-3 overflow-auto font-monospace"
                      style={{ maxHeight: "430px", lineHeight: 2.0, fontSize: "0.95rem" }}
                    >
                      {selected ? (
                        lines.map((line, li) => (
                          <div key={li} style={{ minHeight: "1.4em" }}>
                            {line.map((tok, ti) => (
                              <span key={ti}>
                                {tok.chord && <span className="chord">{tok.chord}</span>}
                                <span>{tok.text}</span>
                              </span>
                            ))}
                          </div>
                        ))
                      ) : (
                        <div className="text-body-secondary">
                          This song does not have any chords in the database.
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* RIGHT COLUMN: Details / Piano / Guitar Tabs (ChordScreen.html) */}
                <div className="col-md-6">
                  <ul className="nav gc-nav-pills">
                    <li className="nav-item">
                      <button
                        type="button"
                        className={`nav-link ${rightTab === "details" ? "active" : ""}`}
                        onClick={() => setRightTab("details")}
                      >
                        Details
                      </button>
                    </li>
                    <li className="nav-item">
                      <button
                        type="button"
                        className={`nav-link ${rightTab === "piano" ? "active" : ""}`}
                        onClick={() => setRightTab("piano")}
                      >
                        Piano
                      </button>
                    </li>
                    <li className="nav-item">
                      <button
                        type="button"
                        className={`nav-link ${rightTab === "guitar" ? "active" : ""}`}
                        onClick={() => setRightTab("guitar")}
                      >
                        Guitar
                      </button>
                    </li>
                  </ul>

                  <div className="gc-tab-pane p-3">
                    {rightTab === "details" && (
                      <div className="space-y-2 small">
                        <div className="form-check mb-2">
                          <input
                            className="form-check-input"
                            type="checkbox"
                            id="nashvilleNumberSystem"
                            checked={nns}
                            onChange={(e) => setNns(e.target.checked)}
                          />
                          <label className="form-check-label" htmlFor="nashvilleNumberSystem">
                            Nashville Number System
                          </label>
                        </div>

                        <div className="d-flex align-items-center gap-2 mb-3">
                          <span className="fw-semibold">Transpose:</span>
                          <div className="btn-group btn-group-sm">
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setSteps((s) => s - 1)}
                            >
                              -
                            </button>
                            <span className="btn btn-outline-secondary disabled">
                              {steps >= 0 ? `+${steps}` : steps}
                            </span>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setSteps((s) => s + 1)}
                            >
                              +
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setSteps(0)}
                            >
                              Reset
                            </button>
                          </div>
                          {selected && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm ms-auto"
                              onClick={pushToStage}
                            >
                              Send to Stageview
                            </button>
                          )}
                        </div>

                        <div className="row g-2 mb-2">
                          <div className="col-4">
                            <label htmlFor="ch-key" className="form-label mb-1">Key</label>
                            <input
                              id="ch-key"
                              className="form-control form-control-sm"
                              value={editing ? draft?.key || "" : selected?.key || ""}
                              disabled={!editing}
                              onChange={(e) => draft && setDraft({ ...draft, key: e.target.value })}
                            />
                          </div>
                          <div className="col-4">
                            <label htmlFor="ch-time-sig" className="form-label mb-1">Time Signature</label>
                            <input
                              id="ch-time-sig"
                              className="form-control form-control-sm gc-tabular"
                              value={selected?.timesignature || "4/4"}
                              disabled
                            />
                          </div>
                          <div className="col-4">
                            <label htmlFor="ch-bpm" className="form-label mb-1">Tempo (BPM)</label>
                            <input
                              id="ch-bpm"
                              className="form-control form-control-sm gc-tabular"
                              value={selected?.bpm || 0}
                              disabled
                            />
                          </div>
                        </div>

                        <div className="mb-2">
                          <label htmlFor="ch-rhythm" className="form-label mb-1">Rhythm Suggestions</label>
                          <input
                            id="ch-rhythm"
                            className="form-control form-control-sm"
                            value={selected?.rhythm || ""}
                            disabled
                          />
                        </div>

                        <div>
                          <label htmlFor="ch-notes" className="form-label mb-1">Notes</label>
                          <textarea
                            id="ch-notes"
                            className="form-control form-control-sm"
                            rows={2}
                            value={selected?.notes || ""}
                            disabled
                          />
                        </div>
                      </div>
                    )}

                    {(rightTab === "piano" || rightTab === "guitar") && (
                      <div className="d-flex flex-wrap gap-2">
                        {diagrams.length === 0 ? (
                          <div className="text-body-secondary small">No chords to diagram.</div>
                        ) : (
                          diagrams.map((d) => (
                            <div key={d.chord} className="border rounded p-2 text-center bg-white text-dark">
                              <div className="fw-bold small text-primary">{d.chord}</div>
                              <img
                                src={resolveBackendUrl(`/media/chords/${rightTab}/${d.file}`)}
                                alt={d.chord}
                                style={{ width: 72, height: 72, objectFit: "contain" }}
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).style.display = "none";
                                }}
                              />
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="modal-footer">
            {!editing ? (
              <>
                <button type="button" className="btn btn-sm btn-secondary" onClick={startNewChord}>
                  NEW
                </button>
                {selected && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => {
                        setDraft({ ...selected });
                        setEditing(true);
                      }}
                    >
                      EDIT
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => removeChord(selected.id)}
                    >
                      DELETE
                    </button>
                  </>
                )}
                <label htmlFor="ch-import-json" className="btn btn-sm btn-outline-secondary mb-0">
                  IMPORT JSON
                  <input
                    id="ch-import-json"
                    type="file"
                    accept=".json"
                    aria-label="Import Chords JSON"
                    onChange={importChords}
                    className="d-none"
                  />
                </label>
              </>
            ) : (
              <>
                <button type="button" className="btn btn-sm btn-primary" onClick={saveChordDraft}>
                  SAVE
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => setEditing(false)}
                >
                  CANCEL
                </button>
              </>
            )}
            <button type="button" className="btn btn-sm btn-secondary ms-auto" onClick={onClose}>
              CLOSE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
