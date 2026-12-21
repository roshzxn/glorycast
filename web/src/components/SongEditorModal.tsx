import { useMemo, useRef, useState } from "react";
import { apiJson } from "../lib/api";
import {
  autoSplitLyricsToSlides,
  decodeVvMarkupToText,
  encodeSlidesToVvMarkup,
  extractSongMetadataFromLyrics,
  extractStanzaLabelFromSlide,
  hasTamilScript,
  resolveTanglishSongTitles,
  splitStanzasFromInput,
  tamilToTanglish,
  toTanglishTitleCase,
  type AutoSplitMode,
} from "../lib/lyrics";
import type { SongRecord } from "../types";

function blankSong(defaultCategory = "Tamil"): SongRecord {
  return {
    id: 0,
    name: "",
    title2: "",
    category: defaultCategory,
    subcat: "",
    font: "Baloo Thambi",
    font2: "Cabin",
    lyrics: "",
    lyrics2: "",
    slideseq: "",
    key: "C",
    tags: "",
    copy: "",
    notes: "",
    yvideo: "",
    bkgndfname: "",
    timestamp: "",
    rating: 0,
    chordsavailable: false,
    usagecount: 0,
  };
}

const SPLIT_MODE_OPTIONS: Array<{ value: AutoSplitMode; label: string }> = [
  { value: "stanza", label: "Auto Stanza (Blank Line / Labels)" },
  { value: "1", label: "1 Line / Slide" },
  { value: "2", label: "2 Lines / Slide" },
  { value: "3", label: "3 Lines / Slide" },
  { value: "4", label: "4 Lines / Slide" },
];

export function SongEditorModal({
  initialSong,
  categories,
  onSaved,
  onClose,
}: {
  initialSong: SongRecord | null;
  categories: string[];
  onSaved: (songId: number) => Promise<void>;
  onClose: () => void;
}) {
  const isNewSong = !initialSong || initialSong.id <= 0;
  const [form, setForm] = useState<SongRecord>(() =>
    initialSong ? { ...initialSong } : blankSong(categories[0] || "Tamil")
  );
  const [editorMode, setEditorMode] = useState<"bulk" | "slides">(() =>
    isNewSong ? "bulk" : "slides"
  );
  const [splitMode, setSplitMode] = useState<AutoSplitMode>("stanza");
  const [bulkPrimary, setBulkPrimary] = useState(() =>
    initialSong ? decodeVvMarkupToText(initialSong.lyrics) : ""
  );
  const [bulkSecondary, setBulkSecondary] = useState(() =>
    initialSong ? decodeVvMarkupToText(initialSong.lyrics2) : ""
  );
  const [tabPrimary, setTabPrimary] = useState<string[]>(() => {
    const list = initialSong ? splitStanzasFromInput(initialSong.lyrics) : [];
    return list.length > 0 ? list : [""];
  });
  const [tabSecondary, setTabSecondary] = useState<string[]>(() => {
    const pLen = initialSong ? Math.max(1, splitStanzasFromInput(initialSong.lyrics).length) : 1;
    const sList = initialSong ? splitStanzasFromInput(initialSong.lyrics2) : [];
    return Array.from({ length: pLen }, (_, i) => sList[i] ?? "");
  });
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [titleEditedManually, setTitleEditedManually] = useState(!isNewSong);
  const [title2EditedManually, setTitle2EditedManually] = useState(
    !isNewSong && Boolean(initialSong?.title2?.trim())
  );
  const [songNumEditedManually, setSongNumEditedManually] = useState(
    !isNewSong && Boolean(initialSong?.subcat?.trim())
  );
  const [keyEditedManually, setKeyEditedManually] = useState(!isNewSong);
  const [authorEditedManually, setAuthorEditedManually] = useState(
    !isNewSong && Boolean(initialSong?.copy?.trim())
  );
  const [fontEditedManually, setFontEditedManually] = useState(!isNewSong);
  const [font2EditedManually, setFont2EditedManually] = useState(!isNewSong);
  const [autoTitleBadge, setAutoTitleBadge] = useState(false);
  const autoTitleSourceRef = useRef<"none" | "header" | "first_line">("none");
  const autoTitle2SourceRef = useRef<"none" | "header" | "first_line">("none");

  function applyExtractedMetadata(
    rawPrimary: string,
    rawSecondary: string,
    options: { force?: boolean; sourceField?: "primary" | "secondary" | "both" } = {}
  ) {
    const force = Boolean(options.force);
    const sourceField = options.sourceField ?? "both";
    const meta = extractSongMetadataFromLyrics(rawPrimary, rawSecondary);
    const tanglishTitles = resolveTanglishSongTitles(meta.title, meta.title2);
    const resolvedTitle = tanglishTitles.title;
    const resolvedTitle2 = tanglishTitles.title2;

    const primaryEmpty = !rawPrimary.trim();
    const secondaryEmpty = !rawSecondary.trim();
    let shouldUpdateTitle = false;
    let shouldClearTitle = false;
    if (sourceField !== "secondary" || force) {
      if (primaryEmpty && !force) {
        if (!titleEditedManually && autoTitleSourceRef.current !== "none") {
          shouldClearTitle = true;
          autoTitleSourceRef.current = "none";
        }
      } else if (resolvedTitle && (force || !titleEditedManually)) {
        if (
          force ||
          meta.titleSource === "header" ||
          autoTitleSourceRef.current !== "header"
        ) {
          shouldUpdateTitle = true;
          autoTitleSourceRef.current = meta.titleSource;
        }
      }
    }

    let shouldUpdateTitle2 = false;
    let shouldClearTitle2 = false;
    if (sourceField !== "primary" || force || meta.title2Source === "header" || hasTamilScript(meta.title)) {
      if (secondaryEmpty && sourceField === "secondary" && !force && !hasTamilScript(meta.title)) {
        if (!title2EditedManually && autoTitle2SourceRef.current === "first_line") {
          shouldClearTitle2 = true;
          autoTitle2SourceRef.current = "none";
        }
      } else if (resolvedTitle2 && (force || !title2EditedManually)) {
        if (
          force ||
          meta.title2Source === "header" ||
          hasTamilScript(meta.title) ||
          autoTitle2SourceRef.current !== "header"
        ) {
          shouldUpdateTitle2 = true;
          autoTitle2SourceRef.current = hasTamilScript(meta.title) ? "header" : meta.title2Source;
        }
      }
    }

    setForm((prev) => {
      const next = { ...prev };
      if (shouldClearTitle) {
        next.name = "";
      } else if (shouldUpdateTitle) {
        next.name = resolvedTitle;
      }
      if (shouldClearTitle2) {
        next.title2 = "";
      } else if (shouldUpdateTitle2) {
        next.title2 = resolvedTitle2;
      }
      if (meta.songNumber && (force || !songNumEditedManually)) {
        next.subcat = meta.songNumber;
      }
      if (meta.key && (force || !keyEditedManually)) {
        next.key = meta.key;
      }
      if (meta.author && (force || !authorEditedManually)) {
        next.copy = meta.author;
      }
      if (sourceField !== "secondary" || force) {
        if (meta.primaryFont && (force || !fontEditedManually)) {
          next.font = meta.primaryFont;
        }
      }
      if (sourceField !== "primary" || force) {
        if (meta.secondaryFont && (force || !font2EditedManually)) {
          next.font2 = meta.secondaryFont;
        }
      }
      return next;
    });

    if (shouldClearTitle) {
      setAutoTitleBadge(false);
    } else if (shouldUpdateTitle) {
      setAutoTitleBadge(true);
      if (force) setTitleEditedManually(false);
    }
    if (force) {
      if (meta.title2) setTitle2EditedManually(false);
      if (meta.songNumber) setSongNumEditedManually(false);
      if (meta.key) setKeyEditedManually(false);
      if (meta.author) setAuthorEditedManually(false);
      if (meta.primaryFont) setFontEditedManually(false);
      if (meta.secondaryFont) setFont2EditedManually(false);
    }
    return meta;
  }

  function handleBulkPrimaryChange(nextRaw: string) {
    const shouldStripHeaders = nextRaw.includes("\n");
    const meta = applyExtractedMetadata(nextRaw, bulkSecondary, {
      force: false,
      sourceField: "primary",
    });
    if (shouldStripHeaders && meta.cleanedLyrics && meta.cleanedLyrics !== nextRaw.trim()) {
      setBulkPrimary(meta.cleanedLyrics);
    } else {
      setBulkPrimary(nextRaw);
    }
  }

  function handleBulkSecondaryChange(nextRaw: string) {
    const shouldStripHeaders = nextRaw.includes("\n");
    const meta = applyExtractedMetadata(bulkPrimary, nextRaw, {
      force: false,
      sourceField: "secondary",
    });
    if (shouldStripHeaders && meta.cleanedSecondary && meta.cleanedSecondary !== nextRaw.trim()) {
      setBulkSecondary(meta.cleanedSecondary);
    } else {
      setBulkSecondary(nextRaw);
    }
  }

  function runMetadataExtraction(force: boolean) {
    const rawP = editorMode === "bulk" ? bulkPrimary : tabPrimary.join("\n\n");
    const rawS = editorMode === "bulk" ? bulkSecondary : tabSecondary.join("\n\n");
    const meta = applyExtractedMetadata(rawP, rawS, { force, sourceField: "both" });
    if (editorMode === "bulk") {
      if (meta.cleanedLyrics && meta.cleanedLyrics !== bulkPrimary.trim()) {
        setBulkPrimary(meta.cleanedLyrics);
      }
      if (meta.cleanedSecondary && meta.cleanedSecondary !== bulkSecondary.trim()) {
        setBulkSecondary(meta.cleanedSecondary);
      }
    }
  }

  const previewSlides = useMemo(() => {
    const pList =
      editorMode === "bulk"
        ? autoSplitLyricsToSlides(bulkPrimary, splitMode)
        : tabPrimary.map((s) => s.trim());
    const sList =
      editorMode === "bulk"
        ? autoSplitLyricsToSlides(bulkSecondary, splitMode)
        : tabSecondary.map((s) => s.trim());
    const count = Math.max(pList.length, sList.length);
    let lastLabel: string | null = null;
    return Array.from({ length: count }, (_, idx) => {
      const primary = pList[idx] ?? "";
      const directLabel = extractStanzaLabelFromSlide(primary);
      if (directLabel) {
        lastLabel = directLabel;
      } else if (splitMode === "stanza") {
        lastLabel = null;
      }
      return {
        index: idx,
        primary,
        secondary: sList[idx] ?? "",
        stanzaLabel: directLabel ?? (splitMode !== "stanza" ? lastLabel : null),
      };
    }).filter((sl) => sl.primary || sl.secondary);
  }, [editorMode, bulkPrimary, bulkSecondary, splitMode, tabPrimary, tabSecondary]);

  function switchEditorMode(nextMode: "bulk" | "slides") {
    if (nextMode === editorMode) return;
    if (nextMode === "slides") {
      const pList = autoSplitLyricsToSlides(bulkPrimary, splitMode);
      const sList = autoSplitLyricsToSlides(bulkSecondary, splitMode);
      const len = Math.max(pList.length, sList.length, 1);
      setTabPrimary(Array.from({ length: len }, (_, i) => pList[i] ?? ""));
      setTabSecondary(Array.from({ length: len }, (_, i) => sList[i] ?? ""));
      setActiveSlideIdx((i) => Math.max(0, Math.min(i, len - 1)));
    } else {
      setBulkPrimary(tabPrimary.map((s) => s.trimEnd()).join("\n\n"));
      setBulkSecondary(tabSecondary.map((s) => s.trimEnd()).join("\n\n"));
    }
    setEditorMode(nextMode);
  }

  function applyAutoSplitToTextareas(modeOverride?: AutoSplitMode) {
    const targetMode = modeOverride ?? splitMode;
    if (editorMode === "bulk") {
      const pFormatted = autoSplitLyricsToSlides(bulkPrimary, targetMode).join("\n\n");
      const sFormatted = autoSplitLyricsToSlides(bulkSecondary, targetMode).join("\n\n");
      setBulkPrimary(pFormatted);
      setBulkSecondary(sFormatted);
    } else {
      const pJoined = tabPrimary.join("\n\n");
      const sJoined = tabSecondary.join("\n\n");
      const pList = autoSplitLyricsToSlides(pJoined, targetMode);
      const sList = autoSplitLyricsToSlides(sJoined, targetMode);
      const len = Math.max(pList.length, sList.length, 1);
      setTabPrimary(Array.from({ length: len }, (_, i) => pList[i] ?? ""));
      setTabSecondary(Array.from({ length: len }, (_, i) => sList[i] ?? ""));
      setActiveSlideIdx(0);
    }
  }

  function updateTabSlide(which: "primary" | "secondary", idx: number, val: string) {
    if (which === "primary") {
      setTabPrimary((prev) => prev.map((v, i) => (i === idx ? val : v)));
    } else {
      setTabSecondary((prev) => prev.map((v, i) => (i === idx ? val : v)));
    }
  }

  function addSlide() {
    const nextIdx = Math.max(tabPrimary.length, tabSecondary.length);
    setTabPrimary((p) => [...p, ""]);
    setTabSecondary((s) => [...s, ""]);
    setActiveSlideIdx(nextIdx);
  }

  function removeSlide(idx: number) {
    if (tabPrimary.length <= 1) return;
    setTabPrimary((p) => p.filter((_, i) => i !== idx));
    setTabSecondary((s) => s.filter((_, i) => i !== idx));
    setActiveSlideIdx((i) => Math.max(0, Math.min(i, tabPrimary.length - 2)));
  }

  async function transliterateCurrent() {
    const sourceText =
      editorMode === "bulk" ? bulkPrimary : (tabPrimary[activeSlideIdx] ?? "");
    if (!sourceText.trim()) return;
    const resp = await apiJson<{ text: string }>("/api/songs/transliterate", "POST", {
      text: sourceText,
    });
    if (editorMode === "bulk") {
      setBulkPrimary(resp.text);
    } else {
      updateTabSlide("primary", activeSlideIdx, resp.text);
    }
  }

  async function handleSave() {
    if (!form.name.trim()) {
      setErr("Song title is required");
      return;
    }
    const finalPrimary =
      editorMode === "bulk"
        ? autoSplitLyricsToSlides(bulkPrimary, splitMode)
        : tabPrimary;
    const finalSecondary =
      editorMode === "bulk"
        ? autoSplitLyricsToSlides(bulkSecondary, splitMode)
        : tabSecondary;

    let finalName = form.name.trim();
    let finalTitle2 = form.title2.trim();
    if (isNewSong && hasTamilScript(finalName)) {
      const conv = resolveTanglishSongTitles(finalName, finalTitle2);
      finalName = conv.title;
      if (!finalTitle2) finalTitle2 = conv.title2;
    }

    const payload: SongRecord = {
      ...form,
      name: finalName,
      title2: finalTitle2,
      lyrics: encodeSlidesToVvMarkup(finalPrimary),
      lyrics2: encodeSlidesToVvMarkup(finalSecondary),
    };

    setSaving(true);
    setErr(null);
    try {
      const res = await apiJson<{ id: number }>("/api/songs", "POST", payload);
      await onSaved(res.id);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save song");
    } finally {
      setSaving(false);
    }
  }

  const maxTabLen = Math.max(tabPrimary.length, tabSecondary.length, 1);

  return (
    <div className="modal d-block show" tabIndex={-1} style={{ backgroundColor: "rgba(0,0,0,0.72)" }}>
      <div className="modal-dialog modal-xl modal-dialog-scrollable" style={{ maxWidth: "1180px" }}>
        <div className="modal-content">
          <div className="modal-header py-2">
            <h5 className="modal-title fs-6 fw-bold">
              <i className="bi-music-note-list me-2 text-primary" />
              {form.id > 0 ? `Edit Song: ${form.name}` : "Add New Song"}
            </h5>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
          </div>

          <div className="modal-body">
            {err && <div className="alert alert-danger py-1 px-2 small">{err}</div>}
            <div className="row g-2 mb-3">
              <div className="col-md-4">
                <div className="d-flex align-items-center justify-content-between mb-1 gap-1">
                  <div className="d-flex align-items-center gap-1 min-w-0">
                    <label htmlFor="se-title" className="form-label small mb-0 text-nowrap">
                      Song Title *
                    </label>
                    {autoTitleBadge && (
                      <span
                        className="badge bg-info-subtle text-info-emphasis border border-info-subtle"
                        style={{ fontSize: "0.65rem" }}
                      >
                        Auto-detected title
                      </span>
                    )}
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    {hasTamilScript(form.name) && (
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-decoration-none text-warning text-nowrap"
                        style={{ fontSize: "0.72rem" }}
                        title="Convert Tamil title to Tanglish"
                        onClick={() => {
                          const conv = resolveTanglishSongTitles(form.name, form.title2);
                          setForm((prev) => ({
                            ...prev,
                            name: conv.title || toTanglishTitleCase(tamilToTanglish(prev.name)),
                            title2: prev.title2.trim() || conv.title2,
                          }));
                        }}
                      >
                        Tanglish
                      </button>
                    )}
                    <button
                      type="button"
                      id="se-redetect-title"
                      aria-label="Auto-Detect Title"
                      className="btn btn-link btn-sm p-0 text-decoration-none text-info text-nowrap"
                      style={{ fontSize: "0.72rem" }}
                      title="Auto-detect Title, Song #, Key, Author, and Font from lyrics"
                      onClick={() => runMetadataExtraction(true)}
                    >
                      Re-Detect Title
                    </button>
                  </div>
                </div>
                <input
                  id="se-title"
                  className="form-control form-control-sm vv-script-bold"
                  value={form.name}
                  onChange={(e) => {
                    setTitleEditedManually(true);
                    setAutoTitleBadge(false);
                    setForm({ ...form, name: e.target.value });
                  }}
                />
              </div>
              <div className="col-md-4">
                <label htmlFor="se-title2" className="form-label small mb-1">Title 2</label>
                <input
                  id="se-title2"
                  className="form-control form-control-sm"
                  value={form.title2}
                  onChange={(e) => {
                    setTitle2EditedManually(true);
                    setForm({ ...form, title2: e.target.value });
                  }}
                />
              </div>
              <div className="col-md-2">
                <label htmlFor="se-category" className="form-label small mb-1">Category</label>
                <input
                  id="se-category"
                  list="song-cat-list"
                  className="form-control form-control-sm"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                />
                <datalist id="song-cat-list">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div className="col-md-2">
                <label htmlFor="se-subcat" className="form-label small mb-1">Song #</label>
                <input
                  id="se-subcat"
                  className="form-control form-control-sm gc-tabular"
                  value={form.subcat}
                  onChange={(e) => {
                    setSongNumEditedManually(true);
                    setForm({ ...form, subcat: e.target.value });
                  }}
                />
              </div>
              <div className="col-md-2">
                <label htmlFor="se-font1" className="form-label small mb-1">Primary Font</label>
                <input
                  id="se-font1"
                  list="font-suggestions"
                  className="form-control form-control-sm"
                  value={form.font}
                  onChange={(e) => {
                    setFontEditedManually(true);
                    setForm({ ...form, font: e.target.value });
                  }}
                />
                <datalist id="font-suggestions">
                  <option value="Baloo Thambi" />
                  <option value="Baloo Thambi 2" />
                  <option value="Baloo Chettan 2" />
                  <option value="Noto Sans Tamil" />
                  <option value="Cabin" />
                  <option value="Tamil Bible" />
                  <option value="Tamil-Ananthi" />
                </datalist>
              </div>
              <div className="col-md-2">
                <label htmlFor="se-font2" className="form-label small mb-1">Font 2</label>
                <input
                  id="se-font2"
                  className="form-control form-control-sm"
                  value={form.font2}
                  onChange={(e) => {
                    setFont2EditedManually(true);
                    setForm({ ...form, font2: e.target.value });
                  }}
                />
              </div>
              <div className="col-md-2">
                <label htmlFor="se-key" className="form-label small mb-1">Key</label>
                <input
                  id="se-key"
                  className="form-control form-control-sm"
                  value={form.key}
                  onChange={(e) => {
                    setKeyEditedManually(true);
                    setForm({ ...form, key: e.target.value });
                  }}
                />
              </div>
              <div className="col-md-2">
                <label htmlFor="se-slideseq" className="form-label small mb-1">Slide Sequence</label>
                <input
                  id="se-slideseq"
                  className="form-control form-control-sm"
                  placeholder="e.g. 1,2,1,3,2"
                  value={form.slideseq}
                  onChange={(e) => setForm({ ...form, slideseq: e.target.value })}
                />
              </div>
              <div className="col-md-2">
                <label htmlFor="se-tags" className="form-label small mb-1">Tags</label>
                <input
                  id="se-tags"
                  className="form-control form-control-sm"
                  value={form.tags}
                  onChange={(e) => setForm({ ...form, tags: e.target.value })}
                />
              </div>
              <div className="col-md-2">
                <label htmlFor="se-copy" className="form-label small mb-1">Author / Copy</label>
                <input
                  id="se-copy"
                  className="form-control form-control-sm"
                  value={form.copy}
                  onChange={(e) => {
                    setAuthorEditedManually(true);
                    setForm({ ...form, copy: e.target.value });
                  }}
                />
              </div>
            </div>

            {/* Editor Mode & Automatic Stanza-Wise Split Controls */}
            <div className="gc-elevated p-2 mb-2 d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div className="d-flex flex-wrap align-items-center gap-2">
                <div className="btn-group btn-group-sm" role="group" aria-label="Lyrics editor mode">
                  <button
                    type="button"
                    className={`btn ${editorMode === "bulk" ? "btn-primary" : "btn-outline-secondary"}`}
                    onClick={() => switchEditorMode("bulk")}
                  >
                    Smart Paste / Stanzas ({previewSlides.length})
                  </button>
                  <button
                    type="button"
                    className={`btn ${editorMode === "slides" ? "btn-primary" : "btn-outline-secondary"}`}
                    onClick={() => switchEditorMode("slides")}
                  >
                    Slide Tabs ({editorMode === "slides" ? maxTabLen : previewSlides.length || 1})
                  </button>
                </div>

                <div className="d-flex align-items-center gap-1">
                  <label htmlFor="se-split-mode" className="small text-body-secondary mb-0">
                    Auto-Split:
                  </label>
                  <select
                    id="se-split-mode"
                    aria-label="Automatic stanza split mode"
                    className="form-select form-select-sm"
                    style={{ width: "auto" }}
                    value={splitMode}
                    onChange={(e) => {
                      const next = e.target.value as AutoSplitMode;
                      setSplitMode(next);
                    }}
                  >
                    {SPLIT_MODE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-outline-info btn-sm"
                    title="Format and split text into stanza blocks right away"
                    onClick={() => applyAutoSplitToTextareas()}
                  >
                    Apply Split
                  </button>
                </div>
              </div>

              <div className="d-flex gap-3 align-items-center">
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm"
                  onClick={transliterateCurrent}
                >
                  Transliterate (Tamil/Mal -&gt; Latin)
                </button>
                <div className="form-check mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="se_chordsavail"
                    checked={form.chordsavailable}
                    onChange={(e) => setForm({ ...form, chordsavailable: e.target.checked })}
                  />
                  <label className="form-check-label small" htmlFor="se_chordsavail">
                    Chords Available
                  </label>
                </div>
              </div>
            </div>

            {editorMode === "bulk" ? (
              <div className="row g-2">
                <div className="col-lg-8">
                  <div className="row g-2">
                    <div className="col-md-6">
                      <label htmlFor="se-bulk-primary" className="form-label small mb-1">
                        Primary Lyrics (Blank line, Verse/Chorus label, or Auto-Split separates stanzas)
                      </label>
                      <textarea
                        id="se-bulk-primary"
                        rows={13}
                        className="form-control"
                        placeholder={"Verse 1\nLine 1...\nLine 2...\n\nChorus\nLine 3...\nLine 4..."}
                        style={{ fontFamily: `"${form.font || "Baloo Thambi"}", "Noto Sans Tamil", sans-serif` }}
                        value={bulkPrimary}
                        onChange={(e) => handleBulkPrimaryChange(e.target.value)}
                      />
                    </div>
                    <div className="col-md-6">
                      <label htmlFor="se-bulk-secondary" className="form-label small mb-1">
                        Secondary / Translation Lyrics (matches stanza order)
                      </label>
                      <textarea
                        id="se-bulk-secondary"
                        rows={13}
                        className="form-control"
                        placeholder={"Stanza 1 translation...\n\nChorus translation..."}
                        style={{ fontFamily: `"${form.font2 || "Cabin"}", "Baloo Thambi", sans-serif` }}
                        value={bulkSecondary}
                        onChange={(e) => handleBulkSecondaryChange(e.target.value)}
                      />
                    </div>
                  </div>
                </div>

                {/* Live Stanza-Wise Slide Cards Preview */}
                <div className="col-lg-4">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <span className="small fw-semibold text-success">
                      Auto-Split Preview ({previewSlides.length} slide{previewSlides.length === 1 ? "" : "s"})
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm py-0 px-2"
                      onClick={() => switchEditorMode("slides")}
                    >
                      Edit Individual Slides
                    </button>
                  </div>
                  <div
                    className="border rounded p-2 d-flex flex-column gap-2 overflow-auto"
                    style={{ maxHeight: 332, backgroundColor: "var(--gc-surface-1)" }}
                  >
                    {previewSlides.length > 0 ? (
                      previewSlides.map((sl) => (
                        <button
                          key={sl.index}
                          type="button"
                          onClick={() => {
                            setActiveSlideIdx(sl.index);
                            switchEditorMode("slides");
                          }}
                          className="btn text-start border rounded p-2 gc-elevated"
                        >
                          <div className="d-flex justify-content-between align-items-center mb-1 gap-1">
                            <div className="d-flex align-items-center gap-1 flex-wrap">
                              <span className="badge text-bg-primary gc-tabular">Slide {sl.index + 1}</span>
                              {sl.stanzaLabel && (
                                <span className="badge bg-info-subtle text-info-emphasis border border-info-subtle">
                                  {sl.stanzaLabel}
                                </span>
                              )}
                            </div>
                            <span className="text-body-secondary" style={{ fontSize: "0.7rem" }}>
                              Click to edit
                            </span>
                          </div>
                          <div
                            className="small fw-semibold"
                            style={{
                              whiteSpace: "pre-wrap",
                              fontFamily: `"${form.font || "Baloo Thambi"}", "Noto Sans Tamil", sans-serif`,
                            }}
                          >
                            {sl.primary}
                          </div>
                          {sl.secondary && (
                            <div
                              className="text-body-secondary mt-1 pt-1 border-top"
                              style={{ whiteSpace: "pre-wrap", fontSize: "0.75rem" }}
                            >
                              {sl.secondary}
                            </div>
                          )}
                        </button>
                      ))
                    ) : (
                      <div className="text-body-secondary small text-center py-5">
                        Paste or type stanzas separated by blank lines or headings like{" "}
                        <code>[Chorus]</code> / <code>Verse 1</code> to split automatically.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <div className="d-flex flex-wrap gap-1 mb-2">
                  {Array.from({ length: maxTabLen }, (_, i) => (
                    <div className="btn-group btn-group-sm" key={i}>
                      <button
                        type="button"
                        className={`btn ${activeSlideIdx === i ? "btn-primary" : "btn-outline-secondary"}`}
                        onClick={() => setActiveSlideIdx(i)}
                      >
                        Slide {i + 1}
                      </button>
                      {maxTabLen > 1 && (
                        <button
                          type="button"
                          className="btn btn-outline-danger"
                          aria-label={`Remove slide ${i + 1}`}
                          onClick={() => removeSlide(i)}
                        >
                          &times;
                        </button>
                      )}
                    </div>
                  ))}
                  <button type="button" className="btn btn-success btn-sm" onClick={addSlide}>
                    + Add Slide
                  </button>
                </div>
                <div className="row g-2">
                  <div className="col-md-6">
                    <label htmlFor="se-slide-primary" className="form-label small">
                      Slide {activeSlideIdx + 1} Primary
                    </label>
                    <textarea
                      id="se-slide-primary"
                      rows={9}
                      className="form-control"
                      style={{ fontFamily: `"${form.font || "Baloo Thambi"}", "Noto Sans Tamil", sans-serif` }}
                      value={tabPrimary[activeSlideIdx] ?? ""}
                      onChange={(e) => updateTabSlide("primary", activeSlideIdx, e.target.value)}
                    />
                  </div>
                  <div className="col-md-6">
                    <label htmlFor="se-slide-secondary" className="form-label small">
                      Slide {activeSlideIdx + 1} Secondary
                    </label>
                    <textarea
                      id="se-slide-secondary"
                      rows={9}
                      className="form-control"
                      style={{ fontFamily: `"${form.font2 || "Cabin"}", "Baloo Thambi", sans-serif` }}
                      value={tabSecondary[activeSlideIdx] ?? ""}
                      onChange={(e) => updateTabSlide("secondary", activeSlideIdx, e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="modal-footer py-2">
            <span className="me-auto small text-body-secondary gc-tabular">
              Saving {previewSlides.length} stanza slide{previewSlides.length === 1 ? "" : "s"}
            </span>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleSave} disabled={saving}>
              {saving ? "SAVING..." : "SAVE"}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              CANCEL
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
