import { useEffect, useState } from "react";
import { apiJson } from "../lib/api";
import { BIBLE_BOOKS } from "../lib/books";
import type { AppConfig, BibleVersionMeta, CrossReferenceItem } from "../types";

export function BibleSelectVersionModal({
  config,
  bibles,
  onSaveConfig,
  onClose,
}: {
  config: AppConfig;
  bibles: BibleVersionMeta[];
  onSaveConfig: (next: AppConfig) => Promise<AppConfig>;
  onClose: () => void;
}) {
  const v1 = bibles.find((b) => b.id === config.version1_id);
  const v2 = bibles.find((b) => b.id === config.version2_id);

  return (
    <div className="modal d-block show" tabIndex={-1} style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
      <div className="modal-dialog modal-lg">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">Bible Version Selection</h5>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
          </div>
          <div className="modal-body">
            <div className="container-fluid">
              <div className="row py-2 align-items-center">
                <div className="col-6">
                  <label htmlFor="bm-primary-version" className="form-label">Primary</label>
                  <select
                    id="bm-primary-version"
                    className="form-select form-select-sm"
                    value={config.version1_id}
                    onChange={(e) =>
                      onSaveConfig({ ...config, version1_id: Number(e.target.value) })
                    }
                  >
                    {bibles.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-6 small text-body-secondary pt-3">
                  {v1 ? `Font: ${v1.selected_font} • ${v1.copyright || v1.file_slug}` : ""}
                </div>
              </div>

              <div className="row py-2 align-items-center">
                <div className="col-6">
                  <label htmlFor="bm-secondary-version" className="form-label">Secondary</label>
                  <select
                    id="bm-secondary-version"
                    className="form-select form-select-sm"
                    value={config.version2_id ?? ""}
                    onChange={(e) =>
                      onSaveConfig({
                        ...config,
                        version2_id: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  >
                    <option value="">(None)</option>
                    {bibles.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-6 small text-body-secondary pt-3">
                  {v2 ? `Font: ${v2.selected_font} • ${v2.copyright || v2.file_slug}` : "Single version"}
                </div>
              </div>

              <div className="row py-2">
                <div className="col-6">
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="singleVersionBoxID"
                      checked={!config.show_dual_in_projector}
                      onChange={(e) =>
                        onSaveConfig({ ...config, show_dual_in_projector: !e.target.checked })
                      }
                    />
                    <label className="form-check-label" htmlFor="singleVersionBoxID">
                      Display Only Primary Version
                    </label>
                  </div>
                </div>
                <div className="col-6">
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="multipleVerseID"
                      checked={config.two_verses_per_slide}
                      onChange={(e) =>
                        onSaveConfig({ ...config, two_verses_per_slide: e.target.checked })
                      }
                    />
                    <label className="form-check-label" htmlFor="multipleVerseID">
                      Display 2 verses per slide
                    </label>
                  </div>
                </div>
              </div>

              <div className="row py-2">
                <div className="col-6">
                  <label htmlFor="bm-book-name-style" className="form-label">Book Name Style</label>
                  <select
                    id="bm-book-name-style"
                    className="form-select form-select-sm"
                    value={config.book_name_style}
                    onChange={(e) =>
                      onSaveConfig({ ...config, book_name_style: Number(e.target.value) })
                    }
                  >
                    <option value={0}>English</option>
                    <option value={1}>Primary Language</option>
                    <option value={2}>Primary Language with English</option>
                    <option value={3}>Primary Language with Secondary</option>
                  </select>
                </div>
              </div>

              <div className="row py-2">
                <div className="col-6">
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="englishList"
                      checked={config.book_selection_in_english}
                      onChange={(e) =>
                        onSaveConfig({ ...config, book_selection_in_english: e.target.checked })
                      }
                    />
                    <label className="form-check-label" htmlFor="englishList">
                      Book selection in English
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              CLOSE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BibleManageVersionModal({
  bibles,
  onChanged,
  onClose,
}: {
  bibles: BibleVersionMeta[];
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState<number>(bibles[0]?.id ?? 0);
  const [fontInput, setFontInput] = useState("");
  const [installedFonts, setInstalledFonts] = useState<string[]>([
    "Baloo Thambi",
    "Cabin",
    "Tamil Bible",
    "Tamil-Ananthi",
    "Bamini",
    "Noto Sans Tamil",
  ]);
  const [msg, setMsg] = useState<string | null>(null);

  const sel = bibles.find((b) => b.id === selectedId) ?? bibles[0];

  useEffect(() => {
    if (sel) setFontInput(sel.selected_font);
  }, [sel?.id]);

  useEffect(() => {
    fetch("/fonts.css")
      .then((r) => r.text())
      .then((css) => {
        const names = Array.from(css.matchAll(/font-family:\s*"([^"]+)"/g)).map((m) => m[1]);
        const unique = Array.from(
          new Set([...names, "Baloo Thambi", "Cabin", "Tamil Bible", "Noto Sans Tamil"])
        ).sort();
        setInstalledFonts(unique);
      })
      .catch(() => {});
  }, []);

  async function saveFont() {
    if (!sel || !fontInput.trim()) return;
    await apiJson(`/api/bibles/${sel.id}/font`, "PUT", { selected_font: fontInput.trim() });
    await onChanged();
    setMsg(`Saved font "${fontInput.trim()}" for ${sel.name}`);
  }

  async function deleteSelected() {
    if (!sel || bibles.length <= 1) return;
    if (!window.confirm(`Delete Bible version "${sel.name}" from database?`)) return;
    await apiJson(`/api/bibles/${sel.id}`, "DELETE");
    await onChanged();
    setMsg(`Deleted ${sel.name}`);
  }

  return (
    <div className="modal d-block show" tabIndex={-1} style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
      <div className="modal-dialog modal-lg">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">Bible Version Manager</h5>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
          </div>
          <div className="modal-body">
            <div className="container-fluid">
              {msg && <div className="alert alert-success py-1 px-2 small">{msg}</div>}
              <div className="row py-2">
                <div className="col-6">
                  <label htmlFor="bm-installed-versions" className="form-label">Installed Versions</label>
                  <select
                    id="bm-installed-versions"
                    size={10}
                    className="form-select form-select-sm"
                    value={sel?.id ?? ""}
                    onChange={(e) => setSelectedId(Number(e.target.value))}
                  >
                    {bibles.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-6">
                  <label htmlFor="bm-selected-version-name" className="form-label">Selected Version</label>
                  <input
                    id="bm-selected-version-name"
                    type="text"
                    className="form-control form-control-sm mb-2"
                    value={sel?.name || ""}
                    disabled
                  />

                  <label htmlFor="bm-selected-copyright" className="form-label">Copyright</label>
                  <input
                    id="bm-selected-copyright"
                    type="text"
                    className="form-control form-control-sm mb-2"
                    value={sel?.copyright || sel?.file_slug || ""}
                    disabled
                  />

                  <label htmlFor="bm-font-custom" className="form-label">Font</label>
                  <div className="row g-1 py-1">
                    <div className="col-6">
                      <select
                        id="bm-font-preset"
                        aria-label="Installed Font Preset"
                        className="form-select form-select-sm"
                        value={installedFonts.includes(fontInput) ? fontInput : ""}
                        onChange={(e) => setFontInput(e.target.value)}
                      >
                        <option value="">Custom...</option>
                        {installedFonts.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-6">
                      <input
                        id="bm-font-custom"
                        type="text"
                        className="form-control form-control-sm"
                        value={fontInput}
                        onChange={(e) => setFontInput(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="d-flex gap-2 pt-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={bibles.length <= 1}
                  onClick={deleteSelected}
                >
                  DELETE BIBLE
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={saveFont}>
                  SAVE
                </button>
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              CLOSE
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RelatedVersesModal({
  title,
  items,
  onSelectVerse,
  onClose,
}: {
  title: string;
  items: CrossReferenceItem[];
  onSelectVerse: (book: number, ch: number, v: number) => void;
  onClose: () => void;
}) {
  return (
    <div className="modal d-block show" tabIndex={-1} style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
      <div className="modal-dialog modal-dialog-scrollable">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">{title}</h5>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
          </div>
          <div className="modal-body p-0">
            {items.length === 0 ? (
              <p className="text-body-secondary fst-italic p-3 mb-0">No related verses found.</p>
            ) : (
              <ul className="list-group list-group-flush">
                {items.map((cr, idx) => {
                  const bName =
                    BIBLE_BOOKS.find((b) => b.number === cr.book)?.name || `Book ${cr.book}`;
                  return (
                    <li
                      key={idx}
                      onClick={() => {
                        onSelectVerse(cr.book, cr.start_chapter, cr.start_verse);
                        onClose();
                      }}
                      className="list-group-item vv-crossref-item"
                    >
                      <strong className="small text-primary">
                        {bName} {cr.start_chapter}:{cr.start_verse}
                      </strong>
                      {cr.verse_text && (
                        <div className="text-body-secondary small mt-1 vv-script-bold">
                          {cr.verse_text}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
