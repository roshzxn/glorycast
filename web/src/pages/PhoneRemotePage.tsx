import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ObsSubPagerBar, ObsSubPagerPills } from "../components/ObsSubPagerPills";
import { RemoteSlidePreview } from "../components/RemoteSlidePreview";
import { apiGet, apiJson } from "../lib/api";
import { useBackendUrl } from "../lib/backend";
import { BIBLE_BOOKS } from "../lib/books";
import { useLiveSocket } from "../lib/ws";
import type {
  AppConfig,
  AudioDeviceInfo,
  BibleSearchHit,
  BibleVerseRow,
  BibleVersionMeta,
  DetectionCandidate,
  LiveSnapshot,
  PresentationMode,
  PresentationState,
  RemoteInfo,
  ScheduleItem,
  SongRecord,
  SongSlidePair,
  SongSummary,
} from "../types";

const LazyResponsiveSlideCanvas = lazy(() =>
  import("../components/SlideCanvas").then((m) => ({ default: m.ResponsiveSlideCanvas }))
);
const LazyRemoteBroadcastPanel = lazy(() =>
  import("../components/RemoteBroadcastPanel").then((m) => ({
    default: m.RemoteBroadcastPanel,
  }))
);

type RemoteTab = "bible" | "songs" | "schedule" | "voice" | "broadcast" | "tools";

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

interface OptimisticPresentation {
  baseRevision: number;
  pres: PresentationState;
  expiresAt: number;
}

const BibleTabPanel = memo(function BibleTabPanel({
  bibles,
  version1Id,
  onSwitchVersion,
  refInput,
  onRefInputChange,
  onJumpRef,
  bibleSearchQ,
  onBibleSearchQChange,
  bibleSearchHits,
  searchingBible,
  onRunSearch,
  onClearSearch,
  bookNum,
  chapterNum,
  bookMeta,
  onBookChange,
  onChapterChange,
  verses,
  liveMode,
  onPresentVerse,
  onAddVerseToSchedule,
}: {
  bibles: BibleVersionMeta[];
  version1Id: number;
  onSwitchVersion: (id: number) => void;
  refInput: string;
  onRefInputChange: (v: string) => void;
  onJumpRef: () => void;
  bibleSearchQ: string;
  onBibleSearchQChange: (v: string) => void;
  bibleSearchHits: BibleSearchHit[];
  searchingBible: boolean;
  onRunSearch: () => void;
  onClearSearch: () => void;
  bookNum: number;
  chapterNum: number;
  bookMeta: (typeof BIBLE_BOOKS)[number];
  onBookChange: (b: number) => void;
  onChapterChange: (c: number) => void;
  verses: BibleVerseRow[];
  liveMode: PresentationMode | null;
  onPresentVerse: (book: number, chapter: number, verse: number, word?: string) => void;
  onAddVerseToSchedule: (book: number, chapter: number, verse: number) => void;
}) {
  return (
    <div>
      <div className="row g-2 mb-2">
        {bibles.length > 0 && (
          <div className="col-5">
            <select
              id="remote-bible-version"
              aria-label="Bible Version"
              className="form-select form-select-sm"
              value={version1Id}
              onChange={(e) => onSwitchVersion(Number(e.target.value))}
            >
              {bibles.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className={bibles.length > 0 ? "col-7" : "col-12"}>
          <div className="input-group input-group-sm">
            <input
              id="remote-bible-ref"
              aria-label="Bible Reference"
              type="text"
              className="form-control"
              value={refInput}
              onChange={(e) => onRefInputChange(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onJumpRef()}
              placeholder="Jump (John 3 16)"
            />
            <button
              type="button"
              className="btn btn-primary"
              style={{ touchAction: "manipulation" }}
              aria-label="Present Reference"
              onClick={onJumpRef}
            >
              <i className="bi-tv" />
            </button>
          </div>
        </div>
      </div>

      <div className="input-group input-group-sm mb-2">
        <input
          id="remote-bible-search"
          aria-label="Search Bible Text"
          type="search"
          className="form-control"
          value={bibleSearchQ}
          onChange={(e) => onBibleSearchQChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onRunSearch()}
          placeholder="Search Bible words (FTS5)..."
        />
        {bibleSearchHits.length > 0 && (
          <button
            type="button"
            className="btn btn-outline-secondary"
            style={{ touchAction: "manipulation" }}
            onClick={onClearSearch}
          >
            Clear
          </button>
        )}
        <button
          type="button"
          className="btn btn-outline-info"
          style={{ touchAction: "manipulation" }}
          disabled={searchingBible}
          onClick={onRunSearch}
        >
          {searchingBible ? "..." : "Find"}
        </button>
      </div>

      {bibleSearchHits.length > 0 ? (
        <div className="list-group">
          {bibleSearchHits.map((hit) => {
            const bName =
              BIBLE_BOOKS.find((b) => b.number === hit.book)?.name ?? `Book ${hit.book}`;
            const isLiveHit =
              liveMode?.type === "verse" &&
              liveMode.book === hit.book &&
              liveMode.chapter === hit.chapter &&
              liveMode.verse === hit.verse;
            return (
              <div
                key={`${hit.book}-${hit.chapter}-${hit.verse}`}
                className={`list-group-item d-flex align-items-start gap-2 ${
                  isLiveHit ? "border-primary border-2" : ""
                }`}
                style={
                  isLiveHit
                    ? { backgroundColor: "rgba(59, 130, 246, 0.16)" }
                    : undefined
                }
              >
                <button
                  type="button"
                  className="btn btn-link text-decoration-none text-start text-reset p-0 flex-grow-1 vv-script-bold"
                  style={{ touchAction: "manipulation" }}
                  onClick={() => onPresentVerse(hit.book, hit.chapter, hit.verse, hit.word)}
                >
                  <div className="small fw-bold text-info">
                    {bName} {hit.chapter}:{hit.verse}
                  </div>
                  <div>{hit.word}</div>
                </button>
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm py-0 px-2 shrink-0"
                  style={{ fontSize: "0.7rem", touchAction: "manipulation" }}
                  onClick={() => onAddVerseToSchedule(hit.book, hit.chapter, hit.verse)}
                  title="Add to schedule"
                >
                  +Sch
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <div className="row g-2 mb-2">
            <div className="col-7">
              <select
                id="remote-bible-book"
                aria-label="Bible Book"
                className="form-select form-select-sm"
                value={bookNum}
                onChange={(e) => onBookChange(Number(e.target.value))}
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
                onChange={(e) => onChapterChange(Number(e.target.value))}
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
            {verses.map((v) => {
              const isLiveVerse =
                liveMode?.type === "verse" &&
                liveMode.book === v.book &&
                liveMode.chapter === v.chapter &&
                liveMode.verse === v.verse;
              return (
                <div
                  key={v.verse}
                  id={`remote-verse-${v.book}-${v.chapter}-${v.verse}`}
                  className={`list-group-item d-flex align-items-start gap-2 ${
                    isLiveVerse ? "border-primary border-2" : ""
                  }`}
                  style={
                    isLiveVerse
                      ? { backgroundColor: "rgba(59, 130, 246, 0.16)" }
                      : undefined
                  }
                >
                  <button
                    type="button"
                    className="btn btn-link text-decoration-none text-start text-reset p-0 flex-grow-1 vv-script-bold"
                    style={{ touchAction: "manipulation" }}
                    onClick={() => onPresentVerse(v.book, v.chapter, v.verse, v.word)}
                  >
                    <span className="badge text-bg-primary me-2 gc-tabular">{v.verse}</span>
                    {isLiveVerse && (
                      <span
                        className="badge text-bg-danger me-2"
                        style={{ fontSize: "0.65rem" }}
                      >
                        LIVE
                      </span>
                    )}
                    {v.word}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm py-0 px-2 shrink-0"
                    style={{ fontSize: "0.7rem", touchAction: "manipulation" }}
                    onClick={() => onAddVerseToSchedule(v.book, v.chapter, v.verse)}
                    title="Add to schedule"
                  >
                    +Sch
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
});

const SongsTabPanel = memo(function SongsTabPanel({
  categories,
  songCat,
  onSongCatChange,
  songMode,
  onToggleSongMode,
  songQuery,
  onSongQueryChange,
  songs,
  selectedSong,
  onClearSelectedSong,
  onOpenSong,
  songSlides,
  loadingSong,
  liveMode,
  obsMaxLines,
  onPresentSlide,
  onSelectObsSub,
  onAddSongToSchedule,
}: {
  categories: string[];
  songCat: string;
  onSongCatChange: (c: string) => void;
  songMode: "title" | "number";
  onToggleSongMode: () => void;
  songQuery: string;
  onSongQueryChange: (q: string) => void;
  songs: SongSummary[];
  selectedSong: SongSummary | null;
  onClearSelectedSong: () => void;
  onOpenSong: (s: SongSummary, presentFirst?: boolean) => void;
  songSlides: SongSlidePair[];
  loadingSong: boolean;
  liveMode: PresentationMode | null;
  obsMaxLines: number;
  onPresentSlide: (songId: number, slideIdx: number) => void;
  onSelectObsSub: (subIdx: number) => void;
  onAddSongToSchedule: (s: SongSummary) => void;
}) {
  return (
    <div>
      <div className="row g-2 mb-2">
        <div className="col-5">
          <select
            id="remote-song-category"
            aria-label="Song Category"
            className="form-select form-select-sm"
            value={songCat}
            onChange={(e) => onSongCatChange(e.target.value)}
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="col-7">
          <div className="input-group input-group-sm">
            <button
              type="button"
              className={`btn ${songMode === "number" ? "btn-info" : "btn-outline-secondary"}`}
              style={{ touchAction: "manipulation" }}
              onClick={onToggleSongMode}
              title="Toggle Title vs Song Number search"
            >
              {songMode === "number" ? "#" : "Txt"}
            </button>
            <input
              id="remote-song-search"
              aria-label="Search Songs"
              type="search"
              className="form-control"
              value={songQuery}
              onChange={(e) => onSongQueryChange(e.target.value)}
              placeholder={
                songMode === "number" ? "Song number..." : "Search Tanglish / Tamil..."
              }
            />
          </div>
        </div>
      </div>

      {selectedSong ? (
        <div>
          <div className="d-flex justify-content-between align-items-center gap-1.5 mb-2">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm text-nowrap"
              style={{ touchAction: "manipulation" }}
              onClick={onClearSelectedSong}
            >
              &larr; Songs
            </button>
            <strong className="text-truncate vv-script-bold flex-grow-1">
              {selectedSong.name}
            </strong>
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm text-nowrap"
              style={{ touchAction: "manipulation" }}
              onClick={() => onAddSongToSchedule(selectedSong)}
            >
              +Sch
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm text-nowrap"
              style={{ touchAction: "manipulation" }}
              onClick={() => onPresentSlide(selectedSong.id, 0)}
            >
              Go Live
            </button>
          </div>
          {loadingSong ? (
            <div className="text-center text-body-secondary small py-4">
              Loading slides...
            </div>
          ) : (
            <div className="list-group">
              {songSlides.map((sl) => {
                const isLiveSlide =
                  liveMode?.type === "lyrics" &&
                  liveMode.song_id === selectedSong.id &&
                  liveMode.slide_idx === sl.index;
                const badge = sl.stanza_label || (sl.is_title_slide ? "Title" : null);
                return (
                  <div
                    key={sl.index}
                    id={`remote-slide-${selectedSong.id}-${sl.index}`}
                    role="button"
                    tabIndex={0}
                    className={`list-group-item list-group-item-action text-start vv-script-bold ${
                      isLiveSlide ? "border-primary border-2" : ""
                    }`}
                    style={{
                      whiteSpace: "pre-wrap",
                      touchAction: "manipulation",
                      backgroundColor: isLiveSlide ? "rgba(59, 130, 246, 0.16)" : undefined,
                    }}
                    onClick={() => onPresentSlide(selectedSong.id, sl.index)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onPresentSlide(selectedSong.id, sl.index);
                      }
                    }}
                  >
                    <div className="d-flex justify-content-between align-items-center mb-1 gap-2">
                      <span className="small text-primary fw-bold gc-tabular">
                        Slide {sl.index + 1}
                        {isLiveSlide && (
                          <span
                            className="badge text-bg-danger ms-2"
                            style={{ fontSize: "0.62rem" }}
                          >
                            LIVE
                          </span>
                        )}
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
                      liveMode?.type === "lyrics" &&
                      (liveMode.obs_sub_count ?? 1) > 1 && (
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
                            subCount={liveMode.obs_sub_count ?? 1}
                            subIndex={liveMode.obs_sub_index ?? 0}
                            linesPer={obsMaxLines}
                            prefix="L"
                            onSelect={onSelectObsSub}
                          />
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="list-group">
          {songs.map((s) => {
            const isLiveSong = liveMode?.type === "lyrics" && liveMode.song_id === s.id;
            return (
              <div
                key={s.id}
                className={`list-group-item d-flex align-items-center gap-2 ${
                  isLiveSong ? "border-primary border-2" : ""
                }`}
                style={
                  isLiveSong ? { backgroundColor: "rgba(59, 130, 246, 0.16)" } : undefined
                }
              >
                <button
                  type="button"
                  className="btn btn-link text-decoration-none text-start text-reset p-0 flex-grow-1"
                  style={{ touchAction: "manipulation" }}
                  onClick={() => onOpenSong(s, false)}
                >
                  <div className="d-flex justify-content-between align-items-center gap-2">
                    <span className="fw-bold vv-script-bold">{s.name}</span>
                    <span className="small text-body-secondary gc-tabular">
                      {s.subcat ? `#${s.subcat}` : s.category}
                    </span>
                  </div>
                  {s.title2 && (
                    <div className="small text-body-secondary vv-script-bold">
                      {s.title2}
                    </div>
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm py-0 px-2 shrink-0"
                  style={{ fontSize: "0.7rem", touchAction: "manipulation" }}
                  onClick={() => onAddSongToSchedule(s)}
                  title="Add to schedule"
                >
                  +Sch
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

const ScheduleTabPanel = memo(function ScheduleTabPanel({
  schedule,
  liveMode,
  onClearAll,
  onTrigger,
  onMove,
  onRemove,
}: {
  schedule: ScheduleItem[];
  liveMode: PresentationMode | null;
  onClearAll: () => void;
  onTrigger: (item: ScheduleItem) => void;
  onMove: (idx: number, delta: -1 | 1) => void;
  onRemove: (idx: number) => void;
}) {
  return (
    <div>
      {schedule.length > 0 && (
        <div className="d-flex justify-content-between align-items-center mb-2">
          <span className="small text-body-secondary">
            {schedule.length} item{schedule.length === 1 ? "" : "s"} in service
          </span>
          <button
            type="button"
            className="btn btn-outline-danger btn-sm py-0 px-2"
            style={{ fontSize: "0.72rem", touchAction: "manipulation" }}
            onClick={() => {
              if (window.confirm(`Clear all ${schedule.length} scheduled items?`)) {
                onClearAll();
              }
            }}
          >
            Clear All
          </button>
        </div>
      )}
      <div className="list-group">
        {schedule.length === 0 ? (
          <div className="text-body-secondary text-center py-4 small">
            Schedule is empty. Use +Sch in Bible or Songs to add items.
          </div>
        ) : (
          schedule.map((item, idx) => {
            const isLiveItem = Boolean(
              liveMode &&
                ((item.kind === "song" &&
                  liveMode.type === "lyrics" &&
                  liveMode.song_id === item.song_id) ||
                  (item.kind === "verse" &&
                    liveMode.type === "verse" &&
                    liveMode.book === item.book &&
                    liveMode.chapter === item.chapter &&
                    liveMode.verse === item.verse))
            );
            return (
              <div
                key={item.id}
                className={`list-group-item d-flex align-items-center gap-2 ${
                  isLiveItem ? "active" : ""
                }`}
              >
                <button
                  type="button"
                  className="btn btn-link text-decoration-none text-start text-reset p-0 flex-grow-1"
                  style={{ touchAction: "manipulation" }}
                  onClick={() => onTrigger(item)}
                >
                  <div className="small text-uppercase fw-bold d-flex align-items-center gap-1">
                    <span className={isLiveItem ? "text-light" : "text-primary"}>
                      {idx + 1}. {item.kind}
                    </span>
                    {isLiveItem && (
                      <span className="badge text-bg-danger" style={{ fontSize: "0.6rem" }}>
                        LIVE
                      </span>
                    )}
                  </div>
                  <div className="vv-script-bold">
                    {item.kind === "verse" ? item.label : item.title}
                  </div>
                </button>
              <div className="btn-group btn-group-sm shrink-0">
                <button
                  type="button"
                  className="btn btn-outline-secondary py-0 px-2"
                  disabled={idx === 0}
                  onClick={() => onMove(idx, -1)}
                  aria-label="Move up"
                >
                  &uarr;
                </button>
                <button
                  type="button"
                  className="btn btn-outline-secondary py-0 px-2"
                  disabled={idx === schedule.length - 1}
                  onClick={() => onMove(idx, 1)}
                  aria-label="Move down"
                >
                  &darr;
                </button>
                <button
                  type="button"
                  className="btn btn-outline-danger py-0 px-2"
                  onClick={() => onRemove(idx)}
                  aria-label="Remove item"
                >
                  &times;
                </button>
              </div>
            </div>
            );
          })
        )}
      </div>
    </div>
  );
});

const VoiceTabPanel = memo(function VoiceTabPanel({
  voiceDevices,
  selectedVoiceDev,
  onSelectVoiceDevice,
  listening,
  onToggleListening,
  voiceBarRef,
  voiceTestText,
  onVoiceTestTextChange,
  onSendTranscript,
  onClearVoice,
  lastTranscript,
  candidates,
  onAcceptCandidate,
  onDismissCandidate,
}: {
  voiceDevices: AudioDeviceInfo[];
  selectedVoiceDev: string;
  onSelectVoiceDevice: (d: string) => void;
  listening: boolean;
  onToggleListening: () => void;
  voiceBarRef: React.RefObject<HTMLDivElement | null>;
  voiceTestText: string;
  onVoiceTestTextChange: (t: string) => void;
  onSendTranscript: () => void;
  onClearVoice: () => void;
  lastTranscript: string;
  candidates: DetectionCandidate[];
  onAcceptCandidate: (id: string) => void;
  onDismissCandidate: (id: string) => void;
}) {
  return (
    <div className="d-flex flex-column gap-2">
      <div className="d-flex gap-2">
        <select
          id="remote-voice-device"
          aria-label="Audio Input Device"
          className="form-select form-select-sm flex-grow-1"
          value={selectedVoiceDev}
          onChange={(e) => onSelectVoiceDevice(e.target.value)}
        >
          <option value="">Default Input Device</option>
          {voiceDevices.map((d) => (
            <option key={d.name} value={d.name}>
              {d.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={`btn btn-sm text-nowrap ${listening ? "btn-danger" : "btn-success"}`}
          style={{ touchAction: "manipulation" }}
          onClick={onToggleListening}
        >
          {listening ? "Stop Mic" : "Start Mic"}
        </button>
      </div>

      <div className="progress" style={{ height: 8 }}>
        <div
          ref={voiceBarRef}
          className={`progress-bar ${listening ? "bg-success" : "bg-secondary"}`}
          style={{ width: "0%" }}
        />
      </div>

      <div className="input-group input-group-sm">
        <input
          id="remote-voice-test"
          type="text"
          className="form-control"
          placeholder="Speak or type phrase (e.g. John 3:16)..."
          value={voiceTestText}
          onChange={(e) => onVoiceTestTextChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onSendTranscript()}
        />
        <button
          type="button"
          className="btn btn-primary"
          style={{ touchAction: "manipulation" }}
          onClick={onSendTranscript}
        >
          Detect
        </button>
        <button
          type="button"
          className="btn btn-outline-secondary"
          style={{ touchAction: "manipulation" }}
          onClick={onClearVoice}
        >
          Clear
        </button>
      </div>

      {lastTranscript && (
        <div className="gc-elevated p-2 rounded small text-body-secondary">
          Heard: <span className="text-light">{lastTranscript}</span>
        </div>
      )}

      <div className="list-group">
        {candidates.length === 0 ? (
          <div className="text-body-secondary text-center py-3 small">
            No voice candidates detected yet.
          </div>
        ) : (
          candidates.map((c) => (
            <div key={c.id} className="list-group-item d-flex align-items-center gap-2">
              <div className="flex-grow-1">
                <div className="small fw-bold text-info">
                  {c.ref_label} ({Math.round(c.confidence * 100)}%)
                </div>
                <div className="small vv-script-bold">{c.preview_text}</div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm shrink-0"
                style={{ touchAction: "manipulation" }}
                onClick={() => onAcceptCandidate(c.id)}
              >
                Go Live
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm shrink-0"
                style={{ touchAction: "manipulation" }}
                onClick={() => onDismissCandidate(c.id)}
              >
                &times;
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
});

export function PhoneRemotePage() {
  const backendUrl = useBackendUrl();
  const [info, setInfo] = useState<RemoteInfo | null>(null);
  const [token, setToken] = useState<string>(
    () => sessionStorage.getItem("vv_remote_token") || ""
  );
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [tab, setTab] = useState<RemoteTab>("bible");
  const [followPc, setFollowPc] = useState(true);
  const [autoScroll, setAutoScroll] = useState(false);
  const [visualPreview, setVisualPreview] = useState(false);
  const [keepAwake, setKeepAwake] = useState(true);
  const [wakeActive, setWakeActive] = useState(false);
  const [optimisticState, setOptimisticState] = useState<OptimisticPresentation | null>(
    null
  );

  // Bible
  const [bibles, setBibles] = useState<BibleVersionMeta[]>([]);
  const [version1Id, setVersion1Id] = useState<number>(1);
  const [refInput, setRefInput] = useState("");
  const [bookNum, setBookNum] = useState(43);
  const [chapterNum, setChapterNum] = useState(3);
  const [verses, setVerses] = useState<BibleVerseRow[]>([]);
  const [bibleSearchQ, setBibleSearchQ] = useState("");
  const [bibleSearchHits, setBibleSearchHits] = useState<BibleSearchHit[]>([]);
  const [searchingBible, setSearchingBible] = useState(false);

  // Songs
  const [categories, setCategories] = useState<string[]>([]);
  const [songCat, setSongCat] = useState("");
  const [songMode, setSongMode] = useState<"title" | "number">("title");
  const [songQuery, setSongQuery] = useState("");
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const [selectedSong, setSelectedSong] = useState<SongSummary | null>(null);
  const [songSlides, setSongSlides] = useState<SongSlidePair[]>([]);
  const [loadingSong, setLoadingSong] = useState(false);

  // Schedule (local optimistic mirror synced from liveSchedule)
  const [localSchedule, setLocalSchedule] = useState<ScheduleItem[] | null>(null);

  // Voice (voiceBarRef avoids 8Hz full-page re-renders!)
  const [voiceDevices, setVoiceDevices] = useState<AudioDeviceInfo[]>([]);
  const [voiceTestText, setVoiceTestText] = useState("");
  const [selectedVoiceDev, setSelectedVoiceDev] = useState("");
  const voiceBarRef = useRef<HTMLDivElement | null>(null);

  // Tools
  const [stageAlertDraft, setStageAlertDraft] = useState("");

  const lastSyncedSignatureRef = useRef<string>("");
  const inFlightSongFetchIdRef = useRef<number | null>(null);
  const selectedSongRef = useRef<SongSummary | null>(null);
  selectedSongRef.current = selectedSong;
  const optimisticTimerRef = useRef<number | undefined>(undefined);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const wakeRef = useRef<WakeLockSentinelLike | null>(null);
  const chapterCacheRef = useRef<Map<string, BibleVerseRow[]>>(new Map());
  const songCacheRef = useRef<Map<number, { song: SongSummary; slides: SongSlidePair[] }>>(
    new Map()
  );
  const lastSongsFetchKeyRef = useRef<string>("");
  const voiceDevicesLoadedRef = useRef(false);

  const showNotice = useCallback((msg: string) => {
    setActionToast(msg);
    window.setTimeout(() => setActionToast((cur) => (cur === msg ? null : cur)), 3000);
  }, []);

  const handleVoiceLevel = useCallback((rms: number) => {
    const el = voiceBarRef.current;
    if (el) {
      const pct = Math.min(100, Math.round(rms * 500));
      el.style.width = `${pct}%`;
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-bs-theme", "dark");
    document.documentElement.setAttribute("data-gc-theme", "oled");
    let cancelled = false;
    setInfo(null);
    async function init() {
      const ri = await apiGet<RemoteInfo>("/api/remote/info?qr=0");
      if (cancelled) return;
      setInfo(ri);
      if (typeof ri.version1_id === "number" && ri.version1_id > 0) {
        setVersion1Id(ri.version1_id);
      }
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
    refreshState,
  } = useLiveSocket(
    "remote",
    token ? `token=${encodeURIComponent(token)}` : "",
    authReady,
    false,
    { onVoiceLevel: handleVoiceLevel }
  );

  // Clear optimistic override as soon as authoritative server revision changes
  useEffect(() => {
    if (!optimisticState || !snapshot) return;
    if (snapshot.presentation.revision !== optimisticState.baseRevision) {
      setOptimisticState(null);
      if (optimisticTimerRef.current) {
        window.clearTimeout(optimisticTimerRef.current);
        optimisticTimerRef.current = undefined;
      }
    }
  }, [snapshot?.presentation.revision, optimisticState]);

  useEffect(() => {
    if (liveSchedule) setLocalSchedule(liveSchedule);
  }, [liveSchedule]);

  const schedule = localSchedule ?? liveSchedule ?? [];

  // Screen Wake Lock
  useEffect(() => {
    if (!authReady || !keepAwake) {
      setWakeActive(false);
      void wakeRef.current?.release().catch(() => {});
      wakeRef.current = null;
      return;
    }

    let cancelled = false;
    async function acquireWake() {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      if (!nav.wakeLock) return;
      try {
        const sentinel = await nav.wakeLock.request("screen");
        if (cancelled) {
          void sentinel.release().catch(() => {});
          return;
        }
        wakeRef.current = sentinel;
        setWakeActive(true);
      } catch {
        setWakeActive(false);
      }
    }

    void acquireWake();
    const onVis = () => {
      if (document.visibilityState === "visible" && keepAwake) {
        void acquireWake();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      void wakeRef.current?.release().catch(() => {});
      wakeRef.current = null;
    };
  }, [authReady, keepAwake]);

  // Load Bible versions & Song category metadata once
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;
    Promise.all([
      apiGet<BibleVersionMeta[]>("/api/bibles").catch(() => []),
      apiGet<string[]>("/api/songs/categories").catch(() => []),
    ]).then(([bs, cats]) => {
      if (cancelled) return;
      setBibles(bs);
      if (bs.length > 0 && !info?.version1_id) setVersion1Id(bs[0].id);
      setCategories(cats);
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, backendUrl, info?.version1_id]);

  useEffect(() => {
    if (!authReady || tab !== "voice" || voiceDevicesLoadedRef.current) return;
    voiceDevicesLoadedRef.current = true;
    apiGet<AudioDeviceInfo[]>("/api/voice/devices")
      .then(setVoiceDevices)
      .catch(() => {});
  }, [authReady, tab]);

  useEffect(() => {
    if (snapshot?.stage.alert_message !== undefined) {
      setStageAlertDraft(snapshot.stage.alert_message);
    }
  }, [snapshot?.stage.alert_message]);

  // Automatic PC -> Remote sync (reset signature when standby; never cancel in-flight song fetch on slide step)
  useEffect(() => {
    if (!authReady || !followPc || !snapshot) return;
    if (!snapshot.presentation.is_live) {
      lastSyncedSignatureRef.current = "";
      return;
    }
    const mode = snapshot.presentation.mode;
    if (mode.type === "verse") {
      const sig = `verse:${mode.book}:${mode.chapter}:${mode.verse}`;
      if (lastSyncedSignatureRef.current === sig) return;
      lastSyncedSignatureRef.current = sig;
      setTab("bible");
      setBibleSearchHits([]);
      setBookNum(mode.book);
      setChapterNum(mode.chapter);
      if (autoScroll) {
        window.setTimeout(() => {
          document
            .getElementById(`remote-verse-${mode.book}-${mode.chapter}-${mode.verse}`)
            ?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 80);
      }
    } else if (mode.type === "lyrics") {
      const sig = `lyrics:${mode.song_id}:${mode.slide_idx}`;
      if (lastSyncedSignatureRef.current === sig) return;
      lastSyncedSignatureRef.current = sig;
      setTab("songs");
      const targetSongId = mode.song_id;
      const targetSlideIdx = mode.slide_idx;
      const cached = songCacheRef.current.get(targetSongId);
      if (cached) {
        if (selectedSongRef.current?.id !== targetSongId) {
          setSelectedSong(cached.song);
          setSongSlides(cached.slides);
        }
        if (autoScroll) {
          window.setTimeout(() => {
            document
              .getElementById(`remote-slide-${targetSongId}-${targetSlideIdx}`)
              ?.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 60);
        }
        return;
      }
      if (
        selectedSongRef.current?.id !== targetSongId &&
        inFlightSongFetchIdRef.current !== targetSongId
      ) {
        inFlightSongFetchIdRef.current = targetSongId;
        setLoadingSong(true);
        Promise.all([
          apiGet<SongRecord>(`/api/songs/${targetSongId}`),
          apiGet<SongSlidePair[]>(`/api/songs/${targetSongId}/slides`),
        ])
          .then(([song, slides]) => {
            const summary: SongSummary = {
              id: song.id,
              name: song.name,
              title2: song.title2,
              category: song.category,
              subcat: song.subcat,
              font: song.font,
              chordsavailable: song.chordsavailable,
            };
            songCacheRef.current.set(targetSongId, { song: summary, slides });
            setSelectedSong(summary);
            setSongSlides(slides);
            if (autoScroll) {
              window.setTimeout(() => {
                document
                  .getElementById(`remote-slide-${targetSongId}-${targetSlideIdx}`)
                  ?.scrollIntoView({ behavior: "smooth", block: "center" });
              }, 80);
            }
          })
          .catch(() => {})
          .finally(() => {
            if (inFlightSongFetchIdRef.current === targetSongId) {
              inFlightSongFetchIdRef.current = null;
            }
            setLoadingSong(false);
          });
      }
    }
  }, [
    authReady,
    followPc,
    autoScroll,
    snapshot?.presentation.is_live,
    snapshot?.presentation.revision,
  ]);

  // Cached chapter loader keyed by version1Id:bookNum:chapterNum
  useEffect(() => {
    if (!authReady) return;
    const cacheKey = `${version1Id}:${bookNum}:${chapterNum}`;
    const cached = chapterCacheRef.current.get(cacheKey);
    if (cached) {
      setVerses(cached);
      return;
    }
    let cancelled = false;
    apiGet<{ primary: BibleVerseRow[] }>(
      `/api/bible/chapter?book=${bookNum}&chapter=${chapterNum}&version1_id=${version1Id}`
    )
      .then((res) => {
        if (cancelled) return;
        const rows = res.primary || [];
        chapterCacheRef.current.set(cacheKey, rows);
        setVerses(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authReady, bookNum, chapterNum, version1Id]);

  // Cached / debounced songs loader
  useEffect(() => {
    if (!authReady || tab !== "songs") return;
    const fetchKey = `${songCat}|${songMode}|${songQuery.trim()}`;
    if (lastSongsFetchKeyRef.current === fetchKey && songs.length > 0) return;

    const delay = songQuery.trim() ? 120 : 0;
    const t = window.setTimeout(() => {
      const qs = new URLSearchParams({ mode: songMode, limit: "80" });
      if (songCat) qs.set("cat", songCat);
      if (songQuery.trim()) qs.set("q", songQuery.trim());
      apiGet<SongSummary[]>(`/api/songs?${qs.toString()}`)
        .then((list) => {
          lastSongsFetchKeyRef.current = fetchKey;
          setSongs(list);
        })
        .catch(() => {});
    }, delay);
    return () => window.clearTimeout(t);
  }, [authReady, tab, songQuery, songCat, songMode, songs.length]);

  const applyOptimistic = useCallback(
    (pres: PresentationState) => {
      if (!snapshot) return;
      if (optimisticTimerRef.current) {
        window.clearTimeout(optimisticTimerRef.current);
      }
      setOptimisticState({
        baseRevision: snapshot.presentation.revision,
        pres,
        expiresAt: Date.now() + 1400,
      });
      optimisticTimerRef.current = window.setTimeout(() => {
        setOptimisticState(null);
      }, 1400);
    },
    [snapshot]
  );

  const predictPresentation = useCallback(
    (payload: Record<string, unknown>, hintText?: string): PresentationState | null => {
      if (!snapshot) return null;
      const cur = optimisticState?.pres ?? snapshot.presentation;
      const action = String(payload.action || "");

      if (action === "blank_toggle") {
        const wasBlank = cur.is_live && cur.mode.type === "blank";
        return {
          ...cur,
          is_live: !wasBlank,
          mode: { type: "blank" },
        };
      }
      if (action === "theme_only_toggle") {
        return { ...cur, theme_only: !cur.theme_only };
      }
      if (action === "close_presentation") {
        return { ...cur, is_live: false, mode: { type: "blank" } };
      }
      if (action === "present_verse") {
        const b = Number(payload.book);
        const c = Number(payload.chapter);
        const v = Number(payload.verse);
        const row = verses.find((r) => r.book === b && r.chapter === c && r.verse === v);
        const nextRow = verses.find((r) => r.book === b && r.chapter === c && r.verse === v + 1);
        const bName = BIBLE_BOOKS.find((m) => m.number === b)?.name ?? `Book ${b}`;
        const primary = row?.word || hintText || "";
        if (!primary) return null;
        return {
          ...cur,
          is_live: true,
          theme_only: false,
          mode: {
            type: "verse",
            book: b,
            chapter: c,
            verse: v,
            ref_text: `${bName} ${c}:${v}`,
            primary,
            secondary: cur.mode.type === "verse" ? null : undefined,
            primary_next: nextRow?.word ?? null,
            secondary_next: null,
            primary_font:
              cur.mode.type === "verse" ? cur.mode.primary_font : "Baloo Thambi",
            secondary_font: null,
            copyright: cur.mode.type === "verse" ? cur.mode.copyright : "",
            primary_rtl: false,
            secondary_rtl: false,
          },
        };
      }
      if (action === "present_song_slide" && selectedSongRef.current) {
        const sid = Number(payload.song_id);
        const idx = Number(payload.slide_idx);
        const sl = songSlides.find((s) => s.index === idx);
        const nextSl = songSlides.find((s) => s.index === idx + 1);
        if (!sl || selectedSongRef.current.id !== sid) return null;
        return {
          ...cur,
          is_live: true,
          theme_only: false,
          mode: {
            type: "lyrics",
            song_id: sid,
            title: selectedSongRef.current.name,
            slide_idx: idx,
            total_slides: songSlides.length,
            primary: sl.primary,
            secondary: sl.secondary ?? null,
            primary_next: nextSl?.primary ?? null,
            secondary_next: nextSl?.secondary ?? null,
            primary_font: selectedSongRef.current.font || "Baloo Thambi",
            secondary_font: null,
            copyright: "",
            stanza_label: sl.stanza_label ?? null,
            is_title_slide: Boolean(sl.is_title_slide),
            obs_sub_index: 0,
            obs_sub_count: 1,
          },
        };
      }
      if ((action === "next_slide" || action === "prev_slide") && cur.is_live) {
        const delta = action === "next_slide" ? 1 : -1;
        if (cur.mode.type === "verse") {
          const vMode = cur.mode;
          const nextV = vMode.verse + delta;
          const row = verses.find(
            (r) => r.book === vMode.book && r.chapter === vMode.chapter && r.verse === nextV
          );
          if (!row) return null;
          const nextAfter = verses.find(
            (r) =>
              r.book === vMode.book && r.chapter === vMode.chapter && r.verse === nextV + 1
          );
          const bName =
            BIBLE_BOOKS.find((m) => m.number === vMode.book)?.name ?? `Book ${vMode.book}`;
          return {
            ...cur,
            mode: {
              ...vMode,
              verse: nextV,
              ref_text: `${bName} ${vMode.chapter}:${nextV}`,
              primary: row.word,
              secondary: null,
              primary_next: nextAfter?.word ?? null,
            },
          };
        }
        if (cur.mode.type === "lyrics") {
          const subCount = cur.mode.obs_sub_count ?? 1;
          const subIdx = cur.mode.obs_sub_index ?? 0;
          if (subCount > 1 && delta > 0 && subIdx + 1 < subCount) {
            return {
              ...cur,
              mode: { ...cur.mode, obs_sub_index: subIdx + 1 },
            };
          }
          if (subCount > 1 && delta < 0 && subIdx > 0) {
            return {
              ...cur,
              mode: { ...cur.mode, obs_sub_index: subIdx - 1 },
            };
          }
          const targetIdx = cur.mode.slide_idx + delta;
          if (
            selectedSongRef.current?.id === cur.mode.song_id &&
            targetIdx >= 0 &&
            targetIdx < songSlides.length
          ) {
            const sl = songSlides[targetIdx];
            const nextSl = songSlides[targetIdx + 1];
            if (sl) {
              return {
                ...cur,
                mode: {
                  ...cur.mode,
                  slide_idx: sl.index,
                  primary: sl.primary,
                  secondary: sl.secondary ?? null,
                  primary_next: nextSl?.primary ?? null,
                  stanza_label: sl.stanza_label ?? null,
                  is_title_slide: Boolean(sl.is_title_slide),
                  obs_sub_index: 0,
                  obs_sub_count: 1,
                },
              };
            }
          }
        }
      }
      return null;
    },
    [snapshot, optimisticState, verses, songSlides]
  );

  const dispatchCommand = useCallback(
    async (payload: Record<string, unknown>, hintText?: string) => {
      const predicted = predictPresentation(payload, hintText);
      if (predicted) applyOptimistic(predicted);

      if (sendCommand(payload)) return;

      const action = String(payload.action || "");
      try {
        switch (action) {
          case "present_verse":
            await apiJson("/api/present/verse", "POST", {
              book: payload.book,
              chapter: payload.chapter,
              verse: payload.verse,
            });
            break;
          case "present_song_slide":
            await apiJson("/api/present/song", "POST", {
              song_id: payload.song_id,
              slide_idx: payload.slide_idx,
            });
            break;
          case "select_song_sub_slide":
            await apiJson("/api/present/song-sub", "POST", {
              sub_index: payload.sub_index,
            });
            break;
          case "next_slide":
            await apiJson("/api/present/command", "POST", { command: "next" });
            break;
          case "prev_slide":
            await apiJson("/api/present/command", "POST", { command: "prev" });
            break;
          case "next_stanza":
            await apiJson("/api/present/command", "POST", { command: "next_stanza" });
            break;
          case "prev_stanza":
            await apiJson("/api/present/command", "POST", { command: "prev_stanza" });
            break;
          case "blank_toggle":
            await apiJson("/api/present/command", "POST", { command: "blank" });
            break;
          case "logo_present":
            await apiJson("/api/present/command", "POST", { command: "logo" });
            break;
          case "theme_only_toggle":
            await apiJson("/api/present/command", "POST", { command: "theme_only" });
            break;
          case "close_presentation":
            await apiJson("/api/present/command", "POST", { command: "close" });
            break;
          case "aux_control":
            await apiJson("/api/aux/control", "POST", { command: payload.command });
            break;
          case "close_aux":
            await apiJson("/api/aux", "DELETE");
            break;
          case "accept_voice_candidate":
            await apiJson(
              `/api/voice/candidates/${encodeURIComponent(String(payload.candidate_id || ""))}/accept`,
              "POST"
            );
            break;
          case "dismiss_voice_candidate":
            await apiJson(
              `/api/voice/candidates/${encodeURIComponent(String(payload.candidate_id || ""))}/dismiss`,
              "POST"
            );
            break;
          default:
            showNotice("WebSocket reconnecting—try again in a moment");
            return;
        }
        void refreshState();
      } catch (e) {
        setOptimisticState(null);
        showNotice(e instanceof Error ? e.message : "Command failed");
      }
    },
    [predictPresentation, applyOptimistic, sendCommand, refreshState, showNotice]
  );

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

  const jumpBibleRef = useCallback(async () => {
    if (!refInput.trim()) return;
    try {
      const r = await apiGet<{ book: number; chapter: number; verse: number }>(
        `/api/bible/ref?q=${encodeURIComponent(refInput)}`
      );
      setBibleSearchHits([]);
      setBookNum(r.book);
      setChapterNum(r.chapter);
      await dispatchCommand({
        action: "present_verse",
        book: r.book,
        chapter: r.chapter,
        verse: r.verse,
      });
    } catch (e) {
      showNotice(e instanceof Error ? e.message : "Invalid reference");
    }
  }, [refInput, dispatchCommand, showNotice]);

  const runBibleSearch = useCallback(async () => {
    const q = bibleSearchQ.trim();
    if (!q) {
      setBibleSearchHits([]);
      return;
    }
    setSearchingBible(true);
    try {
      const hits = await apiGet<BibleSearchHit[]>(
        `/api/bible/search?q=${encodeURIComponent(q)}&limit=40`
      );
      setBibleSearchHits(hits);
      if (hits.length === 0) showNotice("No matching verses found");
    } catch (e) {
      showNotice(e instanceof Error ? e.message : "Search failed");
    } finally {
      setSearchingBible(false);
    }
  }, [bibleSearchQ, showNotice]);

  const switchBibleVersion = useCallback(
    async (nextVersionId: number) => {
      setVersion1Id(nextVersionId);
      chapterCacheRef.current.clear();
      try {
        const st = await apiGet<{ config: AppConfig }>("/api/state");
        await apiJson("/api/config", "PUT", { ...st.config, version1_id: nextVersionId });
      } catch (e) {
        showNotice(e instanceof Error ? e.message : "Could not switch Bible version");
      }
    },
    [showNotice]
  );

  const openSong = useCallback(
    async (s: SongSummary, presentFirst = false) => {
      setSelectedSong(s);
      const cached = songCacheRef.current.get(s.id);
      if (cached) {
        setSongSlides(cached.slides);
        if (presentFirst) {
          await dispatchCommand({ action: "present_song_slide", song_id: s.id, slide_idx: 0 });
        }
        return;
      }
      setLoadingSong(true);
      try {
        const slides = await apiGet<SongSlidePair[]>(`/api/songs/${s.id}/slides`);
        songCacheRef.current.set(s.id, { song: s, slides });
        setSongSlides(slides);
        if (presentFirst) {
          await dispatchCommand({ action: "present_song_slide", song_id: s.id, slide_idx: 0 });
        }
      } catch (e) {
        showNotice(e instanceof Error ? e.message : "Could not load song slides");
      } finally {
        setLoadingSong(false);
      }
    },
    [dispatchCommand, showNotice]
  );

  const saveScheduleList = useCallback(
    async (next: ScheduleItem[], noticeMsg?: string) => {
      setLocalSchedule(next);
      try {
        const saved = await apiJson<ScheduleItem[]>("/api/schedule", "PUT", next);
        setLocalSchedule(saved);
        if (noticeMsg) showNotice(noticeMsg);
      } catch (e) {
        showNotice(e instanceof Error ? e.message : "Schedule update failed");
      }
    },
    [showNotice]
  );

  const addVerseToSchedule = useCallback(
    (book: number, chapter: number, verse: number) => {
      const bName = BIBLE_BOOKS.find((b) => b.number === book)?.name ?? `Book ${book}`;
      const label = `${bName} ${chapter}:${verse}`;
      const next: ScheduleItem[] = [
        ...schedule,
        { kind: "verse", id: `v-${Date.now()}`, book, chapter, verse, label },
      ];
      void saveScheduleList(next, `Added ${label} to schedule`);
    },
    [schedule, saveScheduleList]
  );

  const addSongToSchedule = useCallback(
    (s: SongSummary) => {
      const next: ScheduleItem[] = [
        ...schedule,
        { kind: "song", id: `s-${Date.now()}`, song_id: s.id, title: s.name },
      ];
      void saveScheduleList(next, `Added "${s.name}" to schedule`);
    },
    [schedule, saveScheduleList]
  );

  const moveScheduleItem = useCallback(
    (idx: number, delta: -1 | 1) => {
      const target = idx + delta;
      if (target < 0 || target >= schedule.length) return;
      const next = [...schedule];
      [next[idx], next[target]] = [next[target], next[idx]];
      void saveScheduleList(next);
    },
    [schedule, saveScheduleList]
  );

  const removeScheduleItem = useCallback(
    (idx: number) => {
      const next = schedule.filter((_, i) => i !== idx);
      void saveScheduleList(next);
    },
    [schedule, saveScheduleList]
  );

  const triggerScheduleItem = useCallback(
    async (item: ScheduleItem) => {
      if (item.kind === "verse") {
        setTab("bible");
        setBookNum(item.book);
        setChapterNum(item.chapter);
        await dispatchCommand({
          action: "present_verse",
          book: item.book,
          chapter: item.chapter,
          verse: item.verse,
        });
      } else if (item.kind === "song") {
        setTab("songs");
        await openSong(
          {
            id: item.song_id,
            name: item.title,
            title2: "",
            category: "",
            subcat: "",
            font: "Baloo Thambi",
            chordsavailable: false,
          },
          true
        );
      } else if (item.kind === "media") {
        await apiJson("/api/present/media", "POST", {
          kind: item.media_kind,
          asset_url: item.asset_url,
          fit_contain: true,
        });
      } else if (item.kind === "note") {
        showNotice(`${item.title}: ${item.body}`);
      }
    },
    [dispatchCommand, openSong, showNotice]
  );

  async function transposeStage(delta: number | "reset") {
    const cur = snapshot?.stage.transpose_steps ?? 0;
    const steps = delta === "reset" ? 0 : Math.max(-11, Math.min(11, cur + delta));
    try {
      await apiJson("/api/stage/transpose", "POST", { steps });
    } catch (e) {
      showNotice(e instanceof Error ? e.message : "Transpose failed");
    }
  }

  async function toggleObsField(patch: Partial<NonNullable<typeof snapshot>["obs"]>) {
    if (!snapshot) return;
    try {
      await apiJson("/api/obs", "PUT", { ...snapshot.obs, ...patch });
    } catch (e) {
      showNotice(e instanceof Error ? e.message : "OBS update failed");
    }
  }

  const toggleVoiceListening = useCallback(async () => {
    const isListening = Boolean(snapshot?.voice.listening);
    try {
      if (isListening) {
        await apiJson("/api/voice/stop", "POST");
      } else {
        await apiJson(
          "/api/voice/start",
          "POST",
          selectedVoiceDev ? { input_device: selectedVoiceDev } : undefined
        );
      }
    } catch (e) {
      showNotice(e instanceof Error ? e.message : "Voice control failed");
    }
  }, [snapshot?.voice.listening, selectedVoiceDev, showNotice]);

  const selectVoiceDevice = useCallback(
    async (device: string) => {
      setSelectedVoiceDev(device);
      try {
        const st = await apiGet<{ config: AppConfig }>("/api/state");
        await apiJson("/api/config", "PUT", {
          ...st.config,
          voice: { ...st.config.voice, input_device: device || null },
        });
      } catch (e) {
        showNotice(e instanceof Error ? e.message : "Could not save audio device");
      }
    },
    [showNotice]
  );

  const sendVoiceTranscript = useCallback(async () => {
    const text = voiceTestText.trim();
    if (!text) return;
    try {
      await apiJson("/api/voice/ingest", "POST", { text });
      setVoiceTestText("");
    } catch (e) {
      showNotice(e instanceof Error ? e.message : "Voice detect failed");
    }
  }, [voiceTestText, showNotice]);

  const handlePresentVerse = useCallback(
    (b: number, c: number, v: number, word?: string) => {
      setBookNum(b);
      setChapterNum(c);
      void dispatchCommand({ action: "present_verse", book: b, chapter: c, verse: v }, word);
    },
    [dispatchCommand]
  );

  const handlePresentSlide = useCallback(
    (songId: number, slideIdx: number) => {
      void dispatchCommand({ action: "present_song_slide", song_id: songId, slide_idx: slideIdx });
    },
    [dispatchCommand]
  );

  const handleSelectObsSub = useCallback(
    (subIdx: number) => {
      void dispatchCommand({ action: "select_song_sub_slide", sub_index: subIdx });
    },
    [dispatchCommand]
  );

  const handleBibleSearchQChange = useCallback((v: string) => {
    setBibleSearchQ(v);
    if (!v.trim()) setBibleSearchHits([]);
  }, []);

  const handleClearSearch = useCallback(() => {
    setBibleSearchQ("");
    setBibleSearchHits([]);
  }, []);

  const handleBookChange = useCallback((b: number) => {
    setBookNum(b);
    setChapterNum(1);
  }, []);

  const handleSongCatChange = useCallback((c: string) => {
    setSongCat(c);
    setSelectedSong(null);
  }, []);

  const handleToggleSongMode = useCallback(() => {
    setSongMode((m) => (m === "title" ? "number" : "title"));
  }, []);

  const handleSongQueryChange = useCallback((q: string) => {
    setSongQuery(q);
    setSelectedSong((cur) => (cur ? null : cur));
  }, []);

  const handleClearSelectedSong = useCallback(() => {
    setSelectedSong(null);
  }, []);

  const handleClearSchedule = useCallback(() => {
    void saveScheduleList([], "Schedule cleared");
  }, [saveScheduleList]);

  const handleClearVoice = useCallback(() => {
    void apiJson("/api/voice/clear", "POST").catch(() => {});
  }, []);

  const handleAcceptCandidate = useCallback(
    (id: string) => {
      void dispatchCommand({ action: "accept_voice_candidate", candidate_id: id });
    },
    [dispatchCommand]
  );

  const handleDismissCandidate = useCallback(
    (id: string) => {
      void dispatchCommand({ action: "dismiss_voice_candidate", candidate_id: id });
    },
    [dispatchCommand]
  );

  const handleToggleVisualPreview = useCallback(() => {
    setVisualPreview((v) => !v);
  }, []);

  const bookMeta = useMemo(
    () => BIBLE_BOOKS.find((b) => b.number === bookNum) || BIBLE_BOOKS[0],
    [bookNum]
  );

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
                    style={{ touchAction: "manipulation" }}
                    onClick={() => {
                      if (k === "Clear") setPinInput("");
                      else if (k === "Go") void submitPin();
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

  const pres = optimisticState?.pres ?? snapshot?.presentation;
  const isOptimistic = Boolean(optimisticState);
  const liveMode = pres?.is_live ? pres.mode : null;
  const voice = snapshot?.voice;
  const obsMaxLines = Math.max(1, snapshot?.obs.song_max_lines ?? 2);

  return (
    <div data-bs-theme="dark" data-gc-theme="oled" className="gc-app-shell min-vh-100 pb-4">
      <div className="container-fluid py-2 px-3" style={{ maxWidth: 560 }}>
        {/* Header */}
        <div className="gc-panel px-2.5 py-2 d-flex flex-wrap justify-content-between align-items-center gap-1.5 mb-2">
          <div className="d-flex align-items-center gap-2">
            <span className="fw-bold small">GloryCast</span>
            <span className={`gc-onair-pill ${connected ? "is-standby" : "is-live"}`}>
              <span className={`gc-live-dot ${connected ? "is-standby" : "is-live"}`} />
              {connected ? "Connected" : "Reconnecting"}
            </span>
          </div>
          <div className="d-flex flex-wrap align-items-center gap-1">
            <button
              type="button"
              id="remote-wake-btn"
              className={`btn btn-sm py-0 px-2 ${keepAwake ? (wakeActive ? "btn-success" : "btn-outline-success") : "btn-outline-secondary"}`}
              style={{ fontSize: "0.68rem", touchAction: "manipulation" }}
              onClick={() => setKeepAwake((v) => !v)}
              title="Keep phone screen awake"
            >
              {keepAwake ? "Awake" : "Sleep"}
            </button>
            <button
              type="button"
              id="remote-follow-pc-btn"
              className={`btn btn-sm py-0 px-2 ${followPc ? "btn-primary" : "btn-outline-secondary"}`}
              style={{ fontSize: "0.68rem", touchAction: "manipulation" }}
              onClick={() => setFollowPc((v) => !v)}
              title="Auto-switch Remote tab/verse/song when PC changes"
            >
              Sync: {followPc ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              id="remote-autoscroll-btn"
              className={`btn btn-sm py-0 px-2 ${autoScroll ? "btn-info" : "btn-outline-secondary"}`}
              style={{ fontSize: "0.68rem", touchAction: "manipulation" }}
              onClick={() => setAutoScroll((v) => !v)}
              title="Enable or disable scrolling down on slide switch"
            >
              Scroll: {autoScroll ? "ON" : "OFF"}
            </button>
            {info?.require_pin && (
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm py-0 px-2"
                style={{ fontSize: "0.68rem", touchAction: "manipulation" }}
                onClick={() => {
                  sessionStorage.removeItem("vv_remote_token");
                  setToken("");
                }}
              >
                Lock
              </button>
            )}
          </div>
        </div>

        {actionToast && (
          <div className="alert alert-warning py-1 px-2 small mb-2 d-flex justify-content-between align-items-center">
            <span>{actionToast}</span>
            <button
              type="button"
              className="btn-close btn-close-white"
              style={{ fontSize: "0.6rem" }}
              aria-label="Close"
              onClick={() => setActionToast(null)}
            />
          </div>
        )}

        {/* Fixed 16:9 Live Preview Mirror (Swipe Left/Right for Next/Prev) */}
        <div
          id="remote-live-preview"
          className="gc-panel overflow-hidden bg-black mb-2 position-relative"
          style={{ touchAction: "pan-y", aspectRatio: "16 / 9" }}
          onTouchStart={(e) => {
            const t = e.touches[0];
            if (t) swipeStartRef.current = { x: t.clientX, y: t.clientY };
          }}
          onTouchEnd={(e) => {
            const start = swipeStartRef.current;
            swipeStartRef.current = null;
            const t = e.changedTouches[0];
            if (!start || !t) return;
            const dx = t.clientX - start.x;
            const dy = t.clientY - start.y;
            if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.25) {
              void dispatchCommand({ action: dx < 0 ? "next_slide" : "prev_slide" });
            }
          }}
        >
          {pres ? (
            visualPreview ? (
              <div className="position-relative w-100 h-100">
                <Suspense
                  fallback={
                    <RemoteSlidePreview
                      presentation={pres}
                      obsMaxLines={obsMaxLines}
                      optimistic={isOptimistic}
                      visualPreview={visualPreview}
                      onToggleVisualPreview={handleToggleVisualPreview}
                    />
                  }
                >
                  <LazyResponsiveSlideCanvas presentation={pres} interactivePreview />
                </Suspense>
                <button
                  type="button"
                  id="remote-preview-mode-btn"
                  className="btn btn-sm position-absolute top-0 end-0 m-1.5 py-0 px-1.5 text-white border-0"
                  style={{
                    zIndex: 5,
                    fontSize: "0.6rem",
                    backgroundColor: "rgba(9, 9, 11, 0.72)",
                    touchAction: "manipulation",
                  }}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleVisualPreview();
                  }}
                >
                  HD
                </button>
              </div>
            ) : (
              <RemoteSlidePreview
                presentation={pres}
                obsMaxLines={obsMaxLines}
                optimistic={isOptimistic}
                visualPreview={visualPreview}
                onToggleVisualPreview={handleToggleVisualPreview}
              />
            )
          ) : (
            <div className="w-100 h-100 d-flex align-items-center justify-content-center text-body-secondary small">
              Connecting to live display...
            </div>
          )}
        </div>

        {/* Clean Labeled 2-Row Transport Grid */}
        <div className="gc-panel p-2 mb-2" role="group" aria-label="Remote Transport Controls">
          <div className="row g-1.5">
            <div className="col-4">
              <button
                type="button"
                className="gc-transport-btn w-100 justify-content-center py-2"
                style={{ minHeight: 42, touchAction: "manipulation" }}
                onClick={() => void dispatchCommand({ action: "prev_slide" })}
                aria-label="Previous Slide"
              >
                <i className="bi-arrow-left-circle fs-6" />
                <span className="small fw-semibold ms-1">Prev</span>
              </button>
            </div>
            <div className="col-4">
              <button
                type="button"
                className="gc-transport-btn is-active w-100 justify-content-center py-2"
                style={{ minHeight: 42, touchAction: "manipulation" }}
                onClick={() => void dispatchCommand({ action: "next_slide" })}
                aria-label="Next Slide"
              >
                <i className="bi-arrow-right-circle fs-6" />
                <span className="small fw-semibold ms-1">Next</span>
              </button>
            </div>
            <div className="col-4">
              <button
                type="button"
                className={`gc-transport-btn w-100 justify-content-center py-2 ${
                  pres?.mode.type === "blank" && pres.is_live ? "is-warn-active" : ""
                }`}
                style={{ minHeight: 42, touchAction: "manipulation" }}
                onClick={() => void dispatchCommand({ action: "blank_toggle" })}
                aria-label="Blank Presentation"
              >
                <i className="bi-tv fs-6" />
                <span className="small fw-semibold ms-1">Blank</span>
              </button>
            </div>
            <div className="col-4">
              <button
                type="button"
                className={`gc-transport-btn w-100 justify-content-center py-2 ${
                  pres?.mode.type === "logo" && pres.is_live ? "is-active" : ""
                }`}
                style={{ minHeight: 42, touchAction: "manipulation" }}
                onClick={() => void dispatchCommand({ action: "logo_present" })}
                aria-label="Logo Presentation"
              >
                <i className="bi-image fs-6" />
                <span className="small fw-semibold ms-1">Logo</span>
              </button>
            </div>
            <div className="col-4">
              <button
                type="button"
                className={`gc-transport-btn w-100 justify-content-center py-2 ${
                  pres?.theme_only ? "is-active" : ""
                }`}
                style={{ minHeight: 42, touchAction: "manipulation" }}
                onClick={() => void dispatchCommand({ action: "theme_only_toggle" })}
                aria-label="Toggle Theme Only"
              >
                <i className="bi-palette fs-6" />
                <span className="small fw-semibold ms-1">Theme</span>
              </button>
            </div>
            <div className="col-4">
              <button
                type="button"
                className="gc-transport-btn is-danger w-100 justify-content-center py-2"
                style={{ minHeight: 42, touchAction: "manipulation" }}
                onClick={() => void dispatchCommand({ action: "close_presentation" })}
                aria-label="Close Presentation"
              >
                <i className="bi-x-square fs-6" />
                <span className="small fw-semibold ms-1">Close</span>
              </button>
            </div>
          </div>
        </div>

        {pres?.mode.type === "lyrics" && (
          <ObsSubPagerBar
            id="remote-obs-sub-pager"
            subCount={pres.mode.obs_sub_count ?? 1}
            subIndex={pres.mode.obs_sub_index ?? 0}
            linesPer={obsMaxLines}
            className="gc-panel p-2 mb-2 d-flex flex-wrap align-items-center justify-content-between gap-1.5"
            onSelectSub={handleSelectObsSub}
            onPrevStanza={() => void dispatchCommand({ action: "prev_stanza" })}
            onNextStanza={() => void dispatchCommand({ action: "next_stanza" })}
          />
        )}

        {/* Tabs (BIBLE | SONGS | SCHEDULE | VOICE | BROADCAST | TOOLS) */}
        <ul className="nav gc-nav-pills nav-fill mb-1" role="tablist">
          {(["bible", "songs", "schedule", "voice", "broadcast", "tools"] as const).map((id) => (
            <li className="nav-item" key={id}>
              <button
                type="button"
                className={`nav-link text-uppercase px-1 ${tab === id ? "active" : ""}`}
                style={{ fontSize: "0.68rem", touchAction: "manipulation" }}
                onClick={() => setTab(id)}
              >
                {id === "broadcast" ? "OBS" : id}
                {id === "voice" && voice?.listening && (
                  <span className="ms-1 text-danger">●</span>
                )}
              </button>
            </li>
          ))}
        </ul>

        <div className="gc-tab-pane p-2">
          {tab === "bible" && (
            <BibleTabPanel
              bibles={bibles}
              version1Id={version1Id}
              onSwitchVersion={(id) => void switchBibleVersion(id)}
              refInput={refInput}
              onRefInputChange={setRefInput}
              onJumpRef={() => void jumpBibleRef()}
              bibleSearchQ={bibleSearchQ}
              onBibleSearchQChange={handleBibleSearchQChange}
              bibleSearchHits={bibleSearchHits}
              searchingBible={searchingBible}
              onRunSearch={() => void runBibleSearch()}
              onClearSearch={handleClearSearch}
              bookNum={bookNum}
              chapterNum={chapterNum}
              bookMeta={bookMeta}
              onBookChange={handleBookChange}
              onChapterChange={setChapterNum}
              verses={verses}
              liveMode={liveMode}
              onPresentVerse={handlePresentVerse}
              onAddVerseToSchedule={addVerseToSchedule}
            />
          )}

          {tab === "songs" && (
            <SongsTabPanel
              categories={categories}
              songCat={songCat}
              onSongCatChange={handleSongCatChange}
              songMode={songMode}
              onToggleSongMode={handleToggleSongMode}
              songQuery={songQuery}
              onSongQueryChange={handleSongQueryChange}
              songs={songs}
              selectedSong={selectedSong}
              onClearSelectedSong={handleClearSelectedSong}
              onOpenSong={(s, p) => void openSong(s, p)}
              songSlides={songSlides}
              loadingSong={loadingSong}
              liveMode={liveMode}
              obsMaxLines={obsMaxLines}
              onPresentSlide={handlePresentSlide}
              onSelectObsSub={handleSelectObsSub}
              onAddSongToSchedule={addSongToSchedule}
            />
          )}

          {tab === "schedule" && (
            <ScheduleTabPanel
              schedule={schedule}
              liveMode={liveMode}
              onClearAll={handleClearSchedule}
              onTrigger={(item) => void triggerScheduleItem(item)}
              onMove={moveScheduleItem}
              onRemove={removeScheduleItem}
            />
          )}

          {tab === "voice" && (
            <VoiceTabPanel
              voiceDevices={voiceDevices}
              selectedVoiceDev={selectedVoiceDev}
              onSelectVoiceDevice={(d) => void selectVoiceDevice(d)}
              listening={Boolean(voice?.listening)}
              onToggleListening={() => void toggleVoiceListening()}
              voiceBarRef={voiceBarRef}
              voiceTestText={voiceTestText}
              onVoiceTestTextChange={setVoiceTestText}
              onSendTranscript={() => void sendVoiceTranscript()}
              onClearVoice={handleClearVoice}
              lastTranscript={voice?.last_transcript ?? ""}
              candidates={voice?.candidates ?? []}
              onAcceptCandidate={handleAcceptCandidate}
              onDismissCandidate={handleDismissCandidate}
            />
          )}

          {tab === "broadcast" && (
            <Suspense
              fallback={
                <div className="p-3 text-center small text-body-secondary">
                  Loading Broadcast Controls...
                </div>
              }
            >
              <LazyRemoteBroadcastPanel />
            </Suspense>
          )}

          {tab === "tools" && (
            <div className="d-flex flex-column gap-3">
              <div className="gc-elevated p-2 rounded">
                <div className="small fw-bold text-info mb-2">Remote Preferences</div>
                <div className="d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      autoScroll ? "btn-info" : "btn-outline-secondary"
                    }`}
                    style={{ touchAction: "manipulation" }}
                    onClick={() => setAutoScroll((v) => !v)}
                  >
                    Auto-Scroll: {autoScroll ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      visualPreview ? "btn-primary" : "btn-outline-secondary"
                    }`}
                    style={{ touchAction: "manipulation" }}
                    onClick={handleToggleVisualPreview}
                  >
                    Preview: {visualPreview ? "HD Canvas" : "Fast 16:9"}
                  </button>
                </div>
              </div>

              <div className="gc-elevated p-2 rounded">
                <div className="small fw-bold text-info mb-2">Stage Monitor &amp; Chords</div>
                <div className="input-group input-group-sm mb-2">
                  <input
                    id="remote-stage-alert"
                    type="text"
                    className="form-control"
                    placeholder="Stage alert message..."
                    value={stageAlertDraft}
                    onChange={(e) => setStageAlertDraft(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === "Enter" &&
                      void dispatchCommand({
                        action: "update_stage",
                        alert_message: stageAlertDraft,
                      })
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-warning"
                    style={{ touchAction: "manipulation" }}
                    onClick={() =>
                      void dispatchCommand({
                        action: "update_stage",
                        alert_message: stageAlertDraft,
                      })
                    }
                  >
                    Send
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-secondary"
                    style={{ touchAction: "manipulation" }}
                    onClick={() => {
                      setStageAlertDraft("");
                      void dispatchCommand({ action: "update_stage", alert_message: "" });
                    }}
                  >
                    Clear
                  </button>
                </div>
                <div className="d-flex flex-wrap gap-2 mb-2">
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      snapshot?.stage.show_time ? "btn-primary" : "btn-outline-secondary"
                    }`}
                    style={{ touchAction: "manipulation" }}
                    onClick={() =>
                      void dispatchCommand({
                        action: "update_stage",
                        show_time: !snapshot?.stage.show_time,
                      })
                    }
                  >
                    Clock: {snapshot?.stage.show_time ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      snapshot?.stage.green_screen ? "btn-success" : "btn-outline-secondary"
                    }`}
                    style={{ touchAction: "manipulation" }}
                    onClick={() =>
                      void dispatchCommand({
                        action: "update_stage",
                        green_screen: !snapshot?.stage.green_screen,
                      })
                    }
                  >
                    Green Screen: {snapshot?.stage.green_screen ? "ON" : "OFF"}
                  </button>
                </div>
                <div className="d-flex align-items-center justify-content-between">
                  <span className="small text-body-secondary">
                    Transpose ({(snapshot?.stage.transpose_steps ?? 0) >= 0 ? "+" : ""}
                    {snapshot?.stage.transpose_steps ?? 0})
                  </span>
                  <div className="btn-group btn-group-sm">
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      style={{ touchAction: "manipulation" }}
                      onClick={() => void transposeStage(-1)}
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      style={{ touchAction: "manipulation" }}
                      onClick={() => void transposeStage("reset")}
                    >
                      0
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      style={{ touchAction: "manipulation" }}
                      onClick={() => void transposeStage(1)}
                    >
                      +1
                    </button>
                  </div>
                </div>
              </div>

              <div className="gc-elevated p-2 rounded">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="small fw-bold text-info">AUX Media Output</span>
                  <span
                    className={`badge ${
                      snapshot?.aux.is_live ? "text-bg-success" : "text-bg-secondary"
                    }`}
                  >
                    {snapshot?.aux.is_live ? "LIVE" : "IDLE"}
                  </span>
                </div>
                <div className="d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-outline-light btn-sm flex-fill"
                    style={{ touchAction: "manipulation" }}
                    onClick={() =>
                      void dispatchCommand({
                        action: "aux_control",
                        command: "toggle_pause",
                      })
                    }
                  >
                    {snapshot?.aux.paused ? "Play" : "Pause"}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm flex-fill ${
                      snapshot?.aux.muted ? "btn-warning" : "btn-outline-light"
                    }`}
                    style={{ touchAction: "manipulation" }}
                    onClick={() =>
                      void dispatchCommand({
                        action: "aux_control",
                        command: "toggle_mute",
                      })
                    }
                  >
                    {snapshot?.aux.muted ? "Unmute" : "Mute"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm flex-fill"
                    style={{ touchAction: "manipulation" }}
                    onClick={() => void dispatchCommand({ action: "close_aux" })}
                  >
                    Close AUX
                  </button>
                </div>
              </div>

              {snapshot && (
                <div className="gc-elevated p-2 rounded">
                  <div className="small fw-bold text-info mb-2">OBS Overlay</div>
                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      className={`btn btn-sm flex-fill ${
                        snapshot.obs.enabled ? "btn-primary" : "btn-outline-secondary"
                      }`}
                      style={{ touchAction: "manipulation" }}
                      onClick={() => void toggleObsField({ enabled: !snapshot.obs.enabled })}
                    >
                      OBS: {snapshot.obs.enabled ? "ON" : "OFF"}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm flex-fill ${
                        snapshot.obs.test_overlay ? "btn-warning" : "btn-outline-secondary"
                      }`}
                      style={{ touchAction: "manipulation" }}
                      onClick={() =>
                        void toggleObsField({ test_overlay: !snapshot.obs.test_overlay })
                      }
                    >
                      Test OBS: {snapshot.obs.test_overlay ? "ON" : "OFF"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
