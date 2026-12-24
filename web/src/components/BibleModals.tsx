import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { apiFetch, apiGet, apiJson } from "../lib/api";
import { useBackendUrl } from "../lib/backend";
import { BIBLE_BOOKS } from "../lib/books";
import type {
  AppConfig,
  BibleVersionMeta,
  CrossReferenceItem,
  OnlineBibleCatalogItem,
  OnlineBibleCatalogResponse,
} from "../types";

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
  initialTab = "installed",
  onChanged,
  onClose,
}: {
  bibles: BibleVersionMeta[];
  initialTab?: "installed" | "download";
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"installed" | "download">(
    bibles.length === 0 ? "download" : initialTab
  );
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
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [catalog, setCatalog] = useState<OnlineBibleCatalogResponse | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [langFilter, setLangFilter] = useState("ALL");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [importingUrl, setImportingUrl] = useState<string | null>(null);
  const [uploadingLocal, setUploadingLocal] = useState(false);
  const [customUrl, setCustomUrl] = useState("");
  const [customName, setCustomName] = useState("");

  const sel = bibles.find((b) => b.id === selectedId) ?? bibles[0];

  useEffect(() => {
    if (sel) setFontInput(sel.selected_font);
  }, [sel?.id]);

  const backendUrl = useBackendUrl();

  useEffect(() => {
    apiFetch("/fonts.css")
      .then((r) => r.text())
      .then((css) => {
        const names = Array.from(css.matchAll(/font-family:\s*"([^"]+)"/g)).map((m) => m[1]);
        const unique = Array.from(
          new Set([...names, "Baloo Thambi", "Cabin", "Tamil Bible", "Noto Sans Tamil"])
        ).sort();
        setInstalledFonts(unique);
      })
      .catch(() => {});
  }, [backendUrl]);

  async function loadCatalog(force = false) {
    if (loadingCatalog || (catalog && !force)) return;
    setLoadingCatalog(true);
    setErrMsg(null);
    try {
      const data = await apiGet<OnlineBibleCatalogResponse>("/api/bibles/catalog");
      setCatalog(data);
    } catch (e) {
      setErrMsg(`Could not load catalog: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setLoadingCatalog(false);
    }
  }

  useEffect(() => {
    if (activeTab === "download") {
      loadCatalog(false);
    }
  }, [activeTab]);

  const languages = useMemo(() => {
    const set = new Set((catalog?.items ?? []).map((i) => i.language));
    return Array.from(set).sort();
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return (catalog?.items ?? []).filter((item) => {
      if (langFilter !== "ALL" && item.language !== langFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.language.toLowerCase().includes(q) ||
        item.license_note.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [catalog, langFilter, catalogSearch]);

  function isInstalledCatalogItem(item: OnlineBibleCatalogItem): boolean {
    const n = item.name.toLowerCase();
    const id = item.id.toLowerCase();
    return bibles.some(
      (b) => b.name.toLowerCase() === n || b.file_slug.toLowerCase() === id
    );
  }

  async function installFromUrl(url: string, name?: string) {
    if (!url.trim()) return;
    setImportingUrl(url);
    setErrMsg(null);
    setMsg(null);
    try {
      const res = await apiJson<{ id: number; verses: number; name: string }>(
        "/api/bibles/import-url",
        "POST",
        { url: url.trim(), name: name?.trim() || undefined }
      );
      await onChanged();
      setSelectedId(res.id);
      setMsg(`Installed "${res.name}" (${res.verses.toLocaleString()} verses).`);
    } catch (e) {
      setErrMsg(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setImportingUrl(null);
    }
  }

  async function handleLocalUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingLocal(true);
    setErrMsg(null);
    setMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const params = new URLSearchParams({ filename: file.name });
      const res = await apiFetch(`/api/bibles/import-upload?${params.toString()}`, {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: buf,
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      const parsed = (await res.json()) as { id: number; verses: number; name: string };
      await onChanged();
      setSelectedId(parsed.id);
      setMsg(`Imported "${parsed.name}" (${parsed.verses.toLocaleString()} verses).`);
    } catch (err) {
      setErrMsg(`Upload failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setUploadingLocal(false);
    }
  }

  async function saveFont() {
    if (!sel || !fontInput.trim()) return;
    setErrMsg(null);
    await apiJson(`/api/bibles/${sel.id}/font`, "PUT", { selected_font: fontInput.trim() });
    await onChanged();
    setMsg(`Saved font "${fontInput.trim()}" for ${sel.name}`);
  }

  async function deleteSelected() {
    if (!sel || bibles.length <= 1) return;
    if (!window.confirm(`Delete Bible version "${sel.name}" from database?`)) return;
    setErrMsg(null);
    await apiJson(`/api/bibles/${sel.id}`, "DELETE");
    await onChanged();
    setMsg(`Deleted ${sel.name}`);
  }

  return (
    <div className="modal d-block show" tabIndex={-1} style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
      <div className="modal-dialog modal-lg modal-dialog-scrollable">
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title">Bible Version Manager</h5>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
          </div>
          <div className="modal-body">
            <div className="container-fluid">
              <ul className="nav nav-tabs mb-3" role="tablist">
                <li className="nav-item" role="presentation">
                  <button
                    id="bm-tab-installed"
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "installed"}
                    className={`nav-link ${activeTab === "installed" ? "active" : ""}`}
                    onClick={() => setActiveTab("installed")}
                  >
                    <i className="bi-journal-check me-1" />
                    Installed ({bibles.length})
                  </button>
                </li>
                <li className="nav-item" role="presentation">
                  <button
                    id="bm-tab-download"
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "download"}
                    className={`nav-link ${activeTab === "download" ? "active" : ""}`}
                    onClick={() => setActiveTab("download")}
                  >
                    <i className="bi-cloud-download me-1" />
                    Download / Import Bibles
                  </button>
                </li>
              </ul>

              {msg && (
                <div id="bm-status-msg" className="alert alert-success py-1 px-2 small">
                  {msg}
                </div>
              )}
              {errMsg && (
                <div id="bm-error-msg" className="alert alert-danger py-1 px-2 small">
                  {errMsg}
                </div>
              )}

              {activeTab === "installed" ? (
                bibles.length === 0 ? (
                  <div className="alert alert-info py-2 px-3 small d-flex align-items-center justify-content-between">
                    <span>No Bibles installed in your local library yet.</span>
                    <button
                      id="bm-go-download-btn"
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setActiveTab("download")}
                    >
                      Browse Downloadable Bibles
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="row py-2">
                      <div className="col-6">
                        <label htmlFor="bm-installed-versions" className="form-label">
                          Installed Versions
                        </label>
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
                        <label htmlFor="bm-selected-version-name" className="form-label">
                          Selected Version
                        </label>
                        <input
                          id="bm-selected-version-name"
                          type="text"
                          className="form-control form-control-sm mb-2"
                          value={sel?.name || ""}
                          disabled
                        />

                        <label htmlFor="bm-selected-copyright" className="form-label">
                          Copyright
                        </label>
                        <input
                          id="bm-selected-copyright"
                          type="text"
                          className="form-control form-control-sm mb-2"
                          value={sel?.copyright || sel?.file_slug || ""}
                          disabled
                        />

                        <label htmlFor="bm-font-custom" className="form-label">
                          Font
                        </label>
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
                  </>
                )
              ) : (
                <div id="bm-catalog-panel">
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                    <div className="small text-body-secondary">
                      Direct from{" "}
                      <a
                        href={
                          catalog?.source_url ||
                          "https://github.com/roshzxn/glorycast/tree/feat/berachah-obs-studio/assets/bibles"
                        }
                        target="_blank"
                        rel="noreferrer"
                      >
                        GitHub Bible Repository
                      </a>{" "}
                      ({filteredCatalog.length} shown).
                    </div>
                    <div className="d-flex align-items-center gap-2">
                      {catalog && (
                        <span
                          id="bm-catalog-source-badge"
                          className={`badge ${
                            catalog.source === "live" ? "text-bg-success" : "text-bg-secondary"
                          }`}
                        >
                          {catalog.source === "live" ? "Live Catalog" : "Built-in Catalog"}
                        </span>
                      )}
                      <button
                        id="bm-refresh-catalog"
                        type="button"
                        className="btn btn-outline-secondary btn-sm"
                        disabled={loadingCatalog}
                        onClick={() => loadCatalog(true)}
                      >
                        <i className="bi-arrow-clockwise me-1" />
                        Refresh
                      </button>
                    </div>
                  </div>

                  <div className="row g-2 mb-2">
                    <div className="col-sm-4">
                      <label htmlFor="bm-catalog-lang" className="form-label visually-hidden">
                        Language Filter
                      </label>
                      <select
                        id="bm-catalog-lang"
                        className="form-select form-select-sm"
                        value={langFilter}
                        onChange={(e) => setLangFilter(e.target.value)}
                      >
                        <option value="ALL">All Languages ({languages.length})</option>
                        {languages.map((lang) => (
                          <option key={lang} value={lang}>
                            {lang}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-sm-8">
                      <label htmlFor="bm-catalog-search" className="form-label visually-hidden">
                        Filter Bibles
                      </label>
                      <input
                        id="bm-catalog-search"
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="Search language, Bible version, or license..."
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                      />
                    </div>
                  </div>

                  <div
                    className="border rounded overflow-auto mb-3"
                    style={{ maxHeight: "240px" }}
                  >
                    {loadingCatalog && !catalog ? (
                      <div className="p-3 text-center small text-body-secondary">
                        Extracting Bible catalog from verseview.com/bible-database...
                      </div>
                    ) : filteredCatalog.length === 0 ? (
                      <div className="p-3 text-center small text-body-secondary">
                        No Bible translations match your filter.
                      </div>
                    ) : (
                      <div className="list-group list-group-flush">
                        {filteredCatalog.map((item) => {
                          const installed = isInstalledCatalogItem(item);
                          const busy = importingUrl === item.url;
                          const isOpen =
                            item.license_note.toLowerCase().includes("open") ||
                            item.license_note.toLowerCase().includes("public");
                          return (
                            <div
                              key={item.id}
                              className="list-group-item d-flex align-items-center justify-content-between gap-2 py-2"
                            >
                              <div className="min-w-0">
                                <div className="fw-semibold small text-truncate">
                                  {item.name}
                                  <span className="badge text-bg-dark ms-2">{item.language}</span>
                                  <span className="badge text-bg-secondary ms-1 text-uppercase">
                                    {item.format}
                                  </span>
                                  <span
                                    className={`badge ms-1 ${
                                      isOpen ? "text-bg-success" : "text-bg-warning"
                                    }`}
                                  >
                                    {item.license_note}
                                  </span>
                                </div>
                                <div className="small text-body-secondary text-truncate">
                                  Font: {item.recommended_font}
                                </div>
                              </div>
                              <div className="d-flex align-items-center gap-2 flex-shrink-0">
                                {installed && (
                                  <span className="badge text-bg-primary">Installed</span>
                                )}
                                <button
                                  id={`bm-install-${item.id}`}
                                  type="button"
                                  className={`btn btn-sm ${
                                    installed ? "btn-outline-secondary" : "btn-primary"
                                  }`}
                                  disabled={Boolean(importingUrl) || uploadingLocal}
                                  onClick={() => installFromUrl(item.url, item.name)}
                                >
                                  {busy ? "Installing..." : installed ? "Re-import" : "Install"}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="border rounded p-2">
                    <div className="row g-2 align-items-end">
                      <div className="col-md-6">
                        <label htmlFor="bm-custom-url" className="form-label small mb-1">
                          Import from Direct URL (.db / .zip / .xml)
                        </label>
                        <input
                          id="bm-custom-url"
                          type="url"
                          className="form-control form-control-sm"
                          placeholder="https://.../bible.db or .zip or .xml"
                          value={customUrl}
                          onChange={(e) => setCustomUrl(e.target.value)}
                        />
                      </div>
                      <div className="col-md-3">
                        <label htmlFor="bm-custom-name" className="form-label small mb-1">
                          Display Name (optional)
                        </label>
                        <input
                          id="bm-custom-name"
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="e.g. KJV"
                          value={customName}
                          onChange={(e) => setCustomName(e.target.value)}
                        />
                      </div>
                      <div className="col-md-3">
                        <button
                          id="bm-import-custom-url"
                          type="button"
                          className="btn btn-outline-primary btn-sm w-100"
                          disabled={!customUrl.trim() || Boolean(importingUrl) || uploadingLocal}
                          onClick={() => installFromUrl(customUrl, customName)}
                        >
                          {importingUrl === customUrl.trim() ? "Importing..." : "Import URL"}
                        </button>
                      </div>
                    </div>
                    <div className="row g-2 align-items-center mt-2 pt-2 border-top">
                      <div className="col-sm-5">
                        <label htmlFor="bm-upload-file" className="form-label small mb-0">
                          Import Local Bible File (.db / .zip / .xml)
                        </label>
                      </div>
                      <div className="col-sm-7">
                        <input
                          id="bm-upload-file"
                          type="file"
                          accept=".db,.sqlite,.zip,.xml"
                          className="form-control form-control-sm"
                          disabled={uploadingLocal || Boolean(importingUrl)}
                          onChange={handleLocalUpload}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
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
