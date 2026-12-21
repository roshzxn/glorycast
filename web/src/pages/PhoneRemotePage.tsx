import { useEffect, useState } from "react";
import { ObsSubPagerBar, ObsSubPagerPills } from "../components/ObsSubPagerPills";
import { ResponsiveSlideCanvas } from "../components/SlideCanvas";
import { apiGet, apiJson } from "../lib/api";
import { useBackendUrl } from "../lib/backend";
import { BIBLE_BOOKS } from "../lib/books";
import { useLiveSocket } from "../lib/ws";
import type {
  BibleVerseRow,
  RemoteInfo,
  ScheduleItem,
  SongSlidePair,
  SongSummary,
} from "../types";

type RemoteTab = "bible" | "songs" | "schedule";

export function PhoneRemotePage() {
  const backendUrl = useBackendUrl();
  const [info, setInfo] = useState<RemoteInfo | null>(null);
  const [token, setToken] = useState<string>(
    () => sessionStorage.getItem("vv_remote_token") || ""
  );
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [tab, setTab] = useState<RemoteTab>("bible");

  // Bible
  const [refInput, setRefInput] = useState("");
  const [bookNum, setBookNum] = useState(43);
  const [chapterNum, setChapterNum] = useState(3);
  const [verses, setVerses] = useState<BibleVerseRow[]>([]);

  // Songs
  const [songQuery, setSongQuery] = useState("");
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const [selectedSong, setSelectedSong] = useState<SongSummary | null>(null);
  const [songSlides, setSongSlides] = useState<SongSlidePair[]>([]);

  useEffect(() => {
    document.documentElement.setAttribute("data-bs-theme", "dark");
    document.documentElement.setAttribute("data-gc-theme", "oled");
    let cancelled = false;
    setInfo(null);
    async function init() {
      const ri = await apiGet<RemoteInfo>("/api/remote/info");
      if (cancelled) return;
      setInfo(ri);
      const urlPin = new URLSearchParams(window.location.search).get("pin");
      if (urlPin && ri.require_pin && !token) {
        try {
          const auth = await apiJson<{ ok: boolean; token: string }>(
            "/api/remote/auth",
            "POST",
            { pin: urlPin }
          );
          sessionStorage.setItem("vv_remote_token", auth.token);
          setToken(auth.token);
        } catch {
          setPinError("Invalid PIN in URL");
        }
      }
    }
    init().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [backendUrl]);

  const authReady = info !== null && (!info.require_pin || token.length > 0);
  const {
    snapshot,
    schedule: liveSchedule,
    connected,
    sendCommand,
  } = useLiveSocket(
    "remote",
    token ? `token=${encodeURIComponent(token)}` : "",
    authReady
  );
  const schedule = liveSchedule ?? [];

  useEffect(() => {
    if (!authReady || tab !== "bible") return;
    apiGet<{ primary: BibleVerseRow[] }>(
      `/api/bible/chapter?book=${bookNum}&chapter=${chapterNum}`
    )
      .then((res) => setVerses(res.primary || []))
      .catch(() => {});
  }, [authReady, tab, bookNum, chapterNum]);

  useEffect(() => {
    if (!authReady || tab !== "songs") return;
    const t = window.setTimeout(() => {
      apiGet<SongSummary[]>(`/api/songs?q=${encodeURIComponent(songQuery)}&limit=80`)
        .then(setSongs)
        .catch(() => {});
    }, 150);
    return () => window.clearTimeout(t);
  }, [authReady, tab, songQuery]);

  async function submitPin() {
    setPinError(null);
    try {
      const auth = await apiJson<{ ok: boolean; token: string }>(
        "/api/remote/auth",
        "POST",
        { pin: pinInput }
      );
      sessionStorage.setItem("vv_remote_token", auth.token);
      setToken(auth.token);
    } catch {
      setPinError("Incorrect PIN");
      setPinInput("");
    }
  }

  async function jumpBibleRef() {
    if (!refInput.trim()) return;
    try {
      const r = await apiGet<{ book: number; chapter: number; verse: number }>(
        `/api/bible/ref?q=${encodeURIComponent(refInput)}`
      );
      setBookNum(r.book);
      setChapterNum(r.chapter);
      sendCommand({ action: "present_verse", book: r.book, chapter: r.chapter, verse: r.verse });
    } catch (e) {
      setPinError(e instanceof Error ? e.message : "Invalid reference");
    }
  }

  async function openSong(s: SongSummary) {
    setSelectedSong(s);
    const slides = await apiGet<SongSlidePair[]>(`/api/songs/${s.id}/slides`);
    setSongSlides(slides);
  }

  async function triggerScheduleItem(item: ScheduleItem) {
    if (item.kind === "verse") {
      sendCommand({
        action: "present_verse",
        book: item.book,
        chapter: item.chapter,
        verse: item.verse,
      });
    } else if (item.kind === "song") {
      const slides = await apiGet<SongSlidePair[]>(`/api/songs/${item.song_id}/slides`);
      setSelectedSong({
        id: item.song_id,
        name: item.title,
        title2: "",
        category: "",
        subcat: "",
        font: "Baloo Thambi",
        chordsavailable: false,
      });
      setSongSlides(slides);
      sendCommand({ action: "present_song_slide", song_id: item.song_id, slide_idx: 0 });
    } else if (item.kind === "media") {
      await apiJson("/api/present/media", "POST", {
        kind: item.media_kind,
        asset_url: item.asset_url,
        fit_contain: true,
      });
    }
  }

  if (info?.require_pin && !token) {
    return (
      <div
        data-bs-theme="dark"
        data-gc-theme="oled"
        className="gc-app-shell container-fluid d-flex justify-content-center align-items-center min-vh-100 px-3"
      >
        <div className="card gc-panel shadow" style={{ maxWidth: 340, width: "100%" }}>
          <div className="card-body text-center p-4">
            <div className="d-inline-flex align-items-center justify-content-center rounded-circle mb-2 p-2 gc-elevated">
              <i className="bi-lock-fill fs-4 text-primary" />
            </div>
            <h5 className="mb-1 fw-bold">GloryCast Remote</h5>
            <p className="text-body-secondary small mb-3">Enter 4-digit pairing PIN</p>
            <input
              id="remote-pin-input"
              aria-label="4-digit pairing PIN"
              type="password"
              inputMode="numeric"
              className="form-control form-control-lg text-center gc-tabular mb-2"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitPin()}
              placeholder="••••"
            />
            {pinError && <div className="text-danger small mb-2">{pinError}</div>}
            <div className="row g-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "Clear", "0", "Go"].map((k) => (
                <div className="col-4" key={k}>
                  <button
                    type="button"
                    onClick={() => {
                      if (k === "Clear") setPinInput("");
                      else if (k === "Go") submitPin();
                      else setPinInput((p) => (p + k).slice(0, 8));
                    }}
                    className={`btn w-100 py-2 fw-bold gc-tabular ${k === "Go" ? "btn-primary" : "btn-secondary"}`}
                  >
                    {k}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const bookMeta = BIBLE_BOOKS.find((b) => b.number === bookNum) || BIBLE_BOOKS[0];

  return (
    <div
      data-bs-theme="dark"
      data-gc-theme="oled"
      className="gc-app-shell min-vh-100"
    >
      <div className="container-fluid py-2 px-3" style={{ maxWidth: 540 }}>
        <div className="gc-panel px-3 py-2 d-flex justify-content-between align-items-center mb-2">
          <div className="d-flex align-items-center gap-2">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="2" y="4" width="20" height="14" rx="3" stroke="#3b82f6" strokeWidth="2" />
              <path d="M8 21h8M12 18v3" stroke="#60a5fa" strokeWidth="2" strokeLinecap="round" />
              <path d="M9.5 11.5a3.5 3.5 0 0 1 5 0M7.2 9.2a6.8 6.8 0 0 1 9.6 0" stroke="#93c5fd" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <span className="fw-bold small">GloryCast Remote</span>
            <span className={`gc-onair-pill ${connected ? "is-standby" : "is-live"}`}>
              <span className={`gc-live-dot ${connected ? "is-standby" : "is-live"}`} />
              {connected ? "Connected" : "Reconnecting"}
            </span>
          </div>
          {info?.require_pin && (
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm py-0 px-2"
              onClick={() => {
                sessionStorage.removeItem("vv_remote_token");
                setToken("");
              }}
            >
              Lock
            </button>
          )}
        </div>

        {/* Live Preview Mirror */}
        <div className="gc-panel overflow-hidden bg-black mb-2">
          {snapshot ? (
            <ResponsiveSlideCanvas
              presentation={snapshot.presentation}
              interactivePreview
            />
          ) : (
            <div className="py-5 text-body-secondary small text-center">Waiting for live state...</div>
          )}
        </div>

        {/* Control Buttons */}
        <div className="gc-pill-group w-100 justify-content-between mb-3" role="group" aria-label="Remote Transport Controls">
          <button
            type="button"
            className={`gc-transport-btn flex-fill justify-content-center py-2 ${
              snapshot?.presentation.mode.type === "blank" && snapshot.presentation.is_live
                ? "is-warn-active"
                : ""
            }`}
            onClick={() => sendCommand({ action: "blank_toggle" })}
            title="Blank"
            aria-label="Blank Presentation"
          >
            <i className="bi-tv fs-5" />
          </button>
          <button
            type="button"
            className={`gc-transport-btn flex-fill justify-content-center py-2 ${
              snapshot?.presentation.mode.type === "logo" && snapshot.presentation.is_live
                ? "is-active"
                : ""
            }`}
            onClick={() => sendCommand({ action: "logo_present" })}
            title="Logo"
            aria-label="Logo Presentation"
          >
            <i className="bi-image fs-5" />
          </button>
          <button
            type="button"
            className={`gc-transport-btn flex-fill justify-content-center py-2 ${
              snapshot?.presentation.theme_only ? "is-active" : ""
            }`}
            onClick={() => sendCommand({ action: "theme_only_toggle" })}
            title="Theme Only"
            aria-label="Toggle Theme Only"
          >
            <i className="bi-palette fs-5" />
          </button>
          <button
            type="button"
            className="gc-transport-btn is-danger flex-fill justify-content-center py-2"
            onClick={() => sendCommand({ action: "close_presentation" })}
            title="Close"
            aria-label="Close Presentation"
          >
            <i className="bi-x-square fs-5" />
          </button>
          <div className="gc-transport-sep" />
          <button
            type="button"
            className="gc-transport-btn flex-fill justify-content-center py-2"
            onClick={() => sendCommand({ action: "prev_slide" })}
            title="Previous"
            aria-label="Previous Slide"
          >
            <i className="bi-arrow-left-circle fs-5" />
          </button>
          <button
            type="button"
            className="gc-transport-btn is-active flex-fill justify-content-center py-2"
            onClick={() => sendCommand({ action: "next_slide" })}
            title="Next"
            aria-label="Next Slide"
          >
            <i className="bi-arrow-right-circle fs-5" />
          </button>
        </div>

        {snapshot?.presentation.mode.type === "lyrics" && (
          <ObsSubPagerBar
            id="remote-obs-sub-pager"
            subCount={snapshot.presentation.mode.obs_sub_count ?? 1}
            subIndex={snapshot.presentation.mode.obs_sub_index ?? 0}
            linesPer={Math.max(1, snapshot.obs.song_max_lines ?? 2)}
            className="gc-panel p-2 mb-3 d-flex flex-wrap align-items-center justify-content-between gap-1.5"
            onSelectSub={(subIdx) =>
              sendCommand({ action: "select_song_sub_slide", sub_index: subIdx })
            }
            onPrevStanza={() => sendCommand({ action: "prev_stanza" })}
            onNextStanza={() => sendCommand({ action: "next_stanza" })}
          />
        )}

        {/* Tabs (BIBLE | SONGS | SCHEDULE) */}
        <ul className="nav gc-nav-pills nav-fill" role="tablist">
          {(["bible", "songs", "schedule"] as const).map((id) => (
            <li className="nav-item" key={id}>
              <button
                type="button"
                className={`nav-link text-uppercase ${tab === id ? "active" : ""}`}
                onClick={() => setTab(id)}
              >
                {id}
              </button>
            </li>
          ))}
        </ul>

        <div className="gc-tab-pane p-2">
          {tab === "bible" && (
            <div>
              <div className="input-group mb-2">
                <input
                  id="remote-bible-ref"
                  aria-label="Bible Reference"
                  type="text"
                  className="form-control"
                  value={refInput}
                  onChange={(e) => setRefInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && jumpBibleRef()}
                  placeholder="Reference (John 3 16)"
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  aria-label="Present Reference"
                  onClick={jumpBibleRef}
                >
                  <i className="bi-tv" />
                </button>
              </div>
              <div className="row g-2 mb-2">
                <div className="col-7">
                  <select
                    id="remote-bible-book"
                    aria-label="Bible Book"
                    className="form-select form-select-sm"
                    value={bookNum}
                    onChange={(e) => {
                      setBookNum(Number(e.target.value));
                      setChapterNum(1);
                    }}
                  >
                    {BIBLE_BOOKS.map((b) => (
                      <option key={b.number} value={b.number}>
                        {b.number}. {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-5">
                  <select
                    id="remote-bible-chapter"
                    aria-label="Bible Chapter"
                    className="form-select form-select-sm gc-tabular"
                    value={chapterNum}
                    onChange={(e) => setChapterNum(Number(e.target.value))}
                  >
                    {bookMeta.chapterVerses.map((_, i) => (
                      <option key={i + 1} value={i + 1}>
                        Ch {i + 1}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="list-group">
                {verses.map((v) => (
                  <button
                    key={v.verse}
                    type="button"
                    className="list-group-item list-group-item-action vv-script-bold text-start"
                    onClick={() =>
                      sendCommand({
                        action: "present_verse",
                        book: v.book,
                        chapter: v.chapter,
                        verse: v.verse,
                      })
                    }
                  >
                    <span className="badge text-bg-primary me-2 gc-tabular">{v.verse}</span>
                    {v.word}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === "songs" && (
            <div>
              <div className="input-group mb-2">
                <input
                  id="remote-song-search"
                  aria-label="Search Songs"
                  type="search"
                  className="form-control"
                  value={songQuery}
                  onChange={(e) => setSongQuery(e.target.value)}
                  placeholder="Search songs..."
                />
              </div>

              {selectedSong ? (
                <div>
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      onClick={() => setSelectedSong(null)}
                    >
                      &larr; Songs
                    </button>
                    <strong className="text-truncate ms-2 vv-script-bold">{selectedSong.name}</strong>
                  </div>
                  <div className="list-group">
                    {songSlides.map((sl) => {
                      const isLiveSlide =
                        snapshot?.presentation.mode.type === "lyrics" &&
                        snapshot.presentation.mode.song_id === selectedSong.id &&
                        snapshot.presentation.mode.slide_idx === sl.index;
                      const badge = sl.stanza_label || (sl.is_title_slide ? "Title" : null);
                      return (
                        <div
                          key={sl.index}
                          role="button"
                          tabIndex={0}
                          className={`list-group-item list-group-item-action text-start vv-script-bold ${
                            isLiveSlide ? "border-primary border-2 bg-primary/10" : ""
                          }`}
                          style={{ whiteSpace: "pre-wrap" }}
                          onClick={() =>
                            sendCommand({
                              action: "present_song_slide",
                              song_id: selectedSong.id,
                              slide_idx: sl.index,
                            })
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              sendCommand({
                                action: "present_song_slide",
                                song_id: selectedSong.id,
                                slide_idx: sl.index,
                              });
                            }
                          }}
                        >
                          <div className="d-flex justify-content-between align-items-center mb-1 gap-2">
                            <span className="small text-primary fw-bold gc-tabular">
                              Slide {sl.index + 1}
                            </span>
                            {badge && (
                              <span className="badge text-bg-info" style={{ fontSize: "0.66rem" }}>
                                {badge}
                              </span>
                            )}
                          </div>
                          <div>{sl.primary}</div>
                          {sl.secondary && (
                            <div className="small text-body-secondary mt-1 pt-1 border-top">
                              {sl.secondary}
                            </div>
                          )}
                          {isLiveSlide &&
                            snapshot?.presentation.mode.type === "lyrics" &&
                            (snapshot.presentation.mode.obs_sub_count ?? 1) > 1 && (
                              <div
                                className="d-flex flex-wrap align-items-center gap-1 mt-2 pt-1.5 border-top"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <span
                                  className="text-info fw-semibold"
                                  style={{ fontSize: "0.66rem" }}
                                >
                                  OBS:
                                </span>
                                <ObsSubPagerPills
                                  subCount={snapshot.presentation.mode.obs_sub_count ?? 1}
                                  subIndex={snapshot.presentation.mode.obs_sub_index ?? 0}
                                  linesPer={Math.max(1, snapshot.obs.song_max_lines ?? 2)}
                                  prefix="L"
                                  onSelect={(subIdx) =>
                                    sendCommand({
                                      action: "select_song_sub_slide",
                                      sub_index: subIdx,
                                    })
                                  }
                                />
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="list-group">
                  {songs.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="list-group-item list-group-item-action text-start"
                      onClick={() => openSong(s)}
                    >
                      <div className="fw-bold vv-script-bold">{s.name}</div>
                      {s.title2 && (
                        <div className="small text-body-secondary vv-script-bold">{s.title2}</div>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "schedule" && (
            <div className="list-group">
              {schedule.length === 0 ? (
                <div className="text-body-secondary text-center py-4 small">Schedule is empty.</div>
              ) : (
                schedule.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="list-group-item list-group-item-action text-start"
                    onClick={() => triggerScheduleItem(item)}
                  >
                    <div className="small text-primary text-uppercase fw-bold">{item.kind}</div>
                    <div className="vv-script-bold">
                      {item.kind === "verse" ? item.label : item.title}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
