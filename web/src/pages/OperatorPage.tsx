import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { ObsSubPagerBar, ObsSubPagerPills } from "../components/ObsSubPagerPills";
import { ResponsiveSlideCanvas } from "../components/SlideCanvas";
import { normalizeStageMonitorSettings } from "../components/StageMonitorRenderer";

const BibleManageVersionModal = lazy(() =>
  import("../components/BibleModals").then((m) => ({ default: m.BibleManageVersionModal }))
);
const BibleSelectVersionModal = lazy(() =>
  import("../components/BibleModals").then((m) => ({ default: m.BibleSelectVersionModal }))
);
const RelatedVersesModal = lazy(() =>
  import("../components/BibleModals").then((m) => ({ default: m.RelatedVersesModal }))
);
const ChordsModal = lazy(() =>
  import("../components/ChordsPanel").then((m) => ({ default: m.ChordsModal }))
);
const LyricsCustomizerPanel = lazy(() =>
  import("../components/LyricsCustomizerPanel").then((m) => ({
    default: m.LyricsCustomizerPanel,
  }))
);
const ObsStudioModal = lazy(() =>
  import("../components/ObsStudioModal").then((m) => ({ default: m.ObsStudioModal }))
);
const SongEditorModal = lazy(() =>
  import("../components/SongEditorModal").then((m) => ({ default: m.SongEditorModal }))
);
const StageMonitorCustomizer = lazy(() =>
  import("../components/StageMonitorCustomizer").then((m) => ({
    default: m.StageMonitorCustomizer,
  }))
);
const BackendConnectModal = lazy(() =>
  import("../components/BackendConnectModal").then((m) => ({ default: m.BackendConnectModal }))
);
const ThemeBuilderModal = lazy(() =>
  import("../components/ThemeBuilderModal").then((m) => ({ default: m.ThemeBuilderModal }))
);
const VoiceDetectionDock = lazy(() =>
  import("../components/VoiceDetectionDock").then((m) => ({ default: m.VoiceDetectionDock }))
);
const BroadcastStudioApp = lazy(() =>
  import("../broadcast/studio/StudioApp").then((m) => ({ default: m.StudioApp }))
);
import { apiFetch, apiGet, apiJson } from "../lib/api";
import {
  formatBackendLabel,
  getBackendBaseUrl,
  isRemoteBackend,
  resolveBackendUrl,
  useBackendUrl,
  withBackendQuery,
} from "../lib/backend";
import { BIBLE_BOOKS } from "../lib/books";
import { decodeVvMarkupToText } from "../lib/lyrics";
import {
  CURATED_OBS_PRESETS,
  DEFAULT_SONG_OBS_STYLE,
  OBS_POSITIONS,
  OBS_POSITION_LABELS,
  applyObsPresetToProfile,
  findObsPreset,
  normalizeObsStyle,
} from "../lib/obsPresets";
import { isMainProjectorActive } from "../lib/presenters";
import { useLiveSocket } from "../lib/ws";
import type {
  AppConfig,
  BibleSearchHit,
  BibleVerseRow,
  BibleVersionMeta,
  CrossReferenceItem,
  DisplayMonitorInfo,
  Justification,
  MediaKind,
  NativeWindowKind,
  ObsBgMode,
  ObsPosition,
  ObsSettings,
  RemoteInfo,
  ScheduleItem,
  ScreenSettings,
  SongRecord,
  SongSlidePair,
  SongSummary,
  StageMonitorSettings,
  ThemePreset,
  UiThemeKind,
} from "../types";

const DEFAULT_SCREENS: ScreenSettings = {
  main_screen_enable: true,
  main_verse_enable: true,
  main_song_enable: false,
  main_monitor_index: null,
  main_fullscreen: null,
  stage_screen_enable: false,
  stage_output_enable: true,
  stage_verse_enable: true,
  stage_song_enable: true,
  stage_monitor_index: null,
  stage_fullscreen: false,
  aux_screen_enable: true,
  aux_monitor_index: null,
  aux_fullscreen: false,
  auto_open_on_present: true,
};

type LeftTab = "bible" | "songs";
type RightTab = "verses" | "lyrics" | "search" | "schedule" | "media" | "screens";
type MenuKey = "vv" | "edit" | "bible" | "song" | "help" | null;
type WorkspaceMode = "scripture" | "broadcast";

function inferMediaKind(filename: string): MediaKind {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".mp4") || lower.endsWith(".webm") || lower.endsWith(".mov")) {
    return "video";
  }
  if (lower.endsWith(".mp3") || lower.endsWith(".wav") || lower.endsWith(".ogg")) {
    return "audio";
  }
  return "image";
}

function highlightKeywords(text: string, query: string, enabled: boolean): React.ReactNode {
  const clean = query.trim();
  if (!enabled || !clean) return text;
  const words = clean
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return text;
  const re = new RegExp(`(${words.join("|")})`, "gi");
  return text.split(re).map((p, i) =>
    i % 2 === 1 ? <mark key={i}>{p}</mark> : <React.Fragment key={i}>{p}</React.Fragment>
  );
}

function OperatorVoiceDock({
  listenerRef,
  ...props
}: Omit<React.ComponentProps<typeof VoiceDetectionDock>, "voiceRms"> & {
  listenerRef: React.MutableRefObject<((rms: number) => void) | null>;
}) {
  const [voiceRms, setVoiceRms] = useState(0);
  useEffect(() => {
    listenerRef.current = setVoiceRms;
    return () => {
      listenerRef.current = null;
    };
  }, [listenerRef]);
  return <VoiceDetectionDock {...props} voiceRms={voiceRms} />;
}

export function OperatorPage() {
  const backendUrl = useBackendUrl();
  const voiceRmsListenerRef = useRef<((rms: number) => void) | null>(null);
  const {
    snapshot,
    schedule: liveSchedule,
    connected,
    sendCommand,
  } = useLiveSocket("operator", "", true, true, {
    onVoiceLevel: (rms) => {
      voiceRmsListenerRef.current?.(rms);
    },
  });

  const [config, setConfig] = useState<AppConfig | null>(null);
  const [configCommitTick, setConfigCommitTick] = useState(0);
  const [themes, setThemes] = useState<ThemePreset[]>([]);
  const configRef = useRef<AppConfig | null>(null);
  const themesRef = useRef<ThemePreset[]>([]);
  const configSaveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const themeSaveQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);
  const [dataDir, setDataDir] = useState<string | null>(null);
  const [fontsList, setFontsList] = useState<string[]>([]);
  const [showMonitorView, setShowMonitorView] = useState(true);
  const [monitorClock, setMonitorClock] = useState(() =>
    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  );
  const [nativeUi, setNativeUi] = useState(false);
  const [monitors, setMonitors] = useState<DisplayMonitorInfo[]>([]);
  const [bibles, setBibles] = useState<BibleVersionMeta[]>([]);
  const [backgrounds, setBackgrounds] = useState<string[]>([]);
  const [remoteInfo, setRemoteInfo] = useState<RemoteInfo | null>(null);

  const [leftTab, setLeftTab] = useState<LeftTab>("bible");
  const [rightTab, setRightTab] = useState<RightTab>("verses");
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(() => {
    if (typeof window !== "undefined") {
      const m = new URLSearchParams(window.location.search).get("mode");
      if (m === "broadcast") return "broadcast";
      if (window.sessionStorage.getItem("gc_workspace_mode") === "broadcast") {
        return "broadcast";
      }
    }
    return "scripture";
  });
  const workspaceModeRef = useRef<WorkspaceMode>(workspaceMode);
  workspaceModeRef.current = workspaceMode;
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem("gc_workspace_mode", workspaceMode);
    } catch {
      // ignore storage errors
    }
  }, [workspaceMode]);

  // Bible Tab state
  const [refInput, setRefInput] = useState("");
  const [selBook, setSelBook] = useState(43); // John
  const [selChapter, setSelChapter] = useState(3);
  const [selVerse, setSelVerse] = useState(16);
  const [recentVerses, setRecentVerses] = useState<
    { book: number; chapter: number; verse: number; label: string }[]
  >([
    { book: 19, chapter: 23, verse: 1, label: "Psalm 23:1" },
    { book: 43, chapter: 3, verse: 16, label: "John 3:16" },
  ]);
  const [quickBibleSearch, setQuickBibleSearch] = useState("");
  const [chapterPrimary, setChapterPrimary] = useState<BibleVerseRow[]>([]);
  const [chapterSecondary, setChapterSecondary] = useState<BibleVerseRow[]>([]);

  // Bible Search Tab
  const [bibleSearchQ, setBibleSearchQ] = useState("");
  const [bibleSearchStyle, setBibleSearchStyle] = useState<"contains" | "exact">("contains");
  const [bibleSearchBook, setBibleSearchBook] = useState<number>(0);
  const [bibleHighlight, setBibleHighlight] = useState(true);
  const [bibleSearchSecondary, setBibleSearchSecondary] = useState(false);
  const [bibleHits, setBibleHits] = useState<BibleSearchHit[]>([]);

  // Songs Tab & Lyrics Tab
  const [categories, setCategories] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [songCat, setSongCat] = useState("");
  const [songTag, setSongTag] = useState("");
  const [songMode, setSongMode] = useState("all");
  const [songQ, setSongQ] = useState("");
  const [songSuggestions, setSongSuggestions] = useState<string[]>([]);
  const [songsList, setSongsList] = useState<SongSummary[]>([]);
  const [activeSong, setActiveSong] = useState<SongRecord | null>(null);
  const [activeSlides, setActiveSlides] = useState<SongSlidePair[]>([]);
  const lastSyncedLiveSongRef = useRef<number | null>(null);
  const activeSongRef = useRef<SongRecord | null>(null);
  const activeSlidesRef = useRef<SongSlidePair[]>([]);
  activeSongRef.current = activeSong;
  activeSlidesRef.current = activeSlides;

  // Schedule Tab
  const [selScheduleIdx, setSelScheduleIdx] = useState<number>(0);
  const [schedulePreviewText, setSchedulePreviewText] = useState<string>(
    "Verses and Lyrics goes here.."
  );
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");

  // Graphics & Screens
  const [auxCaption, setAuxCaption] = useState("");
  const [auxFitContain, setAuxFitContain] = useState(true);
  const [mediaTarget, setMediaTarget] = useState<"verse" | "song">("verse");
  const [obsTarget, setObsTarget] = useState<"verse" | "song">("verse");
  const [alertDraft, setAlertDraft] = useState("");
  const [openAccordion, setOpenAccordion] = useState<
    "main" | "stage" | "aux" | "obs" | "remote"
  >("main");
  const [remotePreviewTarget, setRemotePreviewTarget] = useState<
    "remote" | "broadcast" | "operator" | "overlay" | "obs" | "stageview"
  >("remote");

  // Modals & Context Menu
  const [themeBuilderCtx, setThemeBuilderCtx] = useState<{
    open: boolean;
    themeIndex: number;
    sampleKind: "dual_verse" | "song" | "english";
  }>({ open: false, themeIndex: 0, sampleKind: "dual_verse" });
  const [showLyricsCustomizer, setShowLyricsCustomizer] = useState(false);
  const [showObsStudio, setShowObsStudio] = useState(false);
  const [showSongEditor, setShowSongEditor] = useState<{ open: boolean; song: SongRecord | null }>({
    open: false,
    song: null,
  });
  const [showChordsModal, setShowChordsModal] = useState(false);
  const [showRemoteModal, setShowRemoteModal] = useState(false);
  const [showBackendModal, setShowBackendModal] = useState(false);
  const [showBibleSelect, setShowBibleSelect] = useState(false);
  const [showBibleManage, setShowBibleManage] = useState(false);
  const [bibleManageTab, setBibleManageTab] = useState<"installed" | "download">("installed");
  const [installingStarterBible, setInstallingStarterBible] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [relatedModal, setRelatedModal] = useState<{
    open: boolean;
    title: string;
    items: CrossReferenceItem[];
  }>({ open: false, title: "", items: [] });
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    book: number;
    chapter: number;
    verse: number;
    primaryText: string;
    secondaryText: string;
  } | null>(null);

  const uiTheme: UiThemeKind = config?.ui_theme === "midnight" ? "midnight" : "oled";

  useEffect(() => {
    document.documentElement.setAttribute("data-bs-theme", "dark");
    document.documentElement.setAttribute("data-gc-theme", uiTheme);
  }, [uiTheme]);

  async function switchUiTheme(nextTheme: UiThemeKind) {
    if (!config) return;
    const nextCfg: AppConfig = { ...config, ui_theme: nextTheme, dark_mode: true };
    setConfig(nextCfg);
    try {
      await saveConfig(nextCfg);
    } catch {
      notify("Could not save theme preference");
    }
  }

  async function quickInstallStarterBible() {
    setInstallingStarterBible(true);
    try {
      const res = await apiJson<{ id: number; verses: number; name: string }>(
        "/api/bibles/import-url",
        "POST",
        {
          url: "https://raw.githubusercontent.com/sajeevavahini/bibles/main/King%20James%20Version%20(1769).xml",
          name: "King James Version (KJV)",
        }
      );
      await refreshBootstrap();
      notify(`Installed "${res.name}" (${res.verses.toLocaleString()} verses)`);
    } catch (e) {
      notify(`Bible install failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setInstallingStarterBible(false);
    }
  }

  function notify(text: string) {
    setToast(text);
    window.setTimeout(() => setToast((cur) => (cur === text ? null : cur)), 3500);
  }

  async function refreshBootstrap() {
    try {
      const boot = await apiGet<{
        snapshot: unknown;
        config: AppConfig;
        themes: ThemePreset[];
        schedule: ScheduleItem[];
        native_ui?: boolean;
        monitors?: DisplayMonitorInfo[];
        data_dir?: string | null;
        bibles: BibleVersionMeta[];
        backgrounds: string[];
        categories: string[];
        fonts?: string[];
        remote_basic?: Omit<RemoteInfo, "qr_svg">;
      }>("/api/bootstrap");
      configRef.current = boot.config;
      themesRef.current = boot.themes;
      setConfig(boot.config);
      setThemes(boot.themes);
      setSchedule(boot.schedule);
      setNativeUi(Boolean(boot.native_ui));
      setMonitors(boot.monitors ?? []);
      setDataDir(boot.data_dir ?? null);
      setBibles(boot.bibles);
      setBackgrounds(boot.backgrounds);
      setCategories(boot.categories);
      if (boot.remote_basic) {
        setRemoteInfo((prev) => ({
          ...boot.remote_basic!,
          qr_svg: prev?.qr_svg ?? "",
        }));
      }
      if (boot.fonts && boot.fonts.length > 0) setFontsList(boot.fonts);
      return;
    } catch {
      // Fallback for older remote backends without /api/bootstrap
    }

    const [st, bs, bgs, cats, ri, fl] = await Promise.all([
      apiGet<{
        snapshot: unknown;
        config: AppConfig;
        themes: ThemePreset[];
        schedule: ScheduleItem[];
        native_ui?: boolean;
        monitors?: DisplayMonitorInfo[];
        data_dir?: string | null;
      }>("/api/state"),
      apiGet<BibleVersionMeta[]>("/api/bibles"),
      apiGet<string[]>("/api/media/backgrounds"),
      apiGet<string[]>("/api/songs/categories"),
      apiGet<RemoteInfo>("/api/remote/info"),
      apiGet<string[]>("/api/fonts").catch(() => []),
    ]);
    configRef.current = st.config;
    themesRef.current = st.themes;
    setConfig(st.config);
    setThemes(st.themes);
    setSchedule(st.schedule);
    setNativeUi(Boolean(st.native_ui));
    setMonitors(st.monitors ?? []);
    setDataDir(st.data_dir ?? null);
    setBibles(bs);
    setBackgrounds(bgs);
    setCategories(cats);
    setRemoteInfo(ri);
    if (fl.length > 0) setFontsList(fl);
  }

  useEffect(() => {
    if (!showRemoteModal) return;
    apiGet<RemoteInfo>(`/api/remote/info?qr=1&target=${encodeURIComponent(remotePreviewTarget)}`)
      .then(setRemoteInfo)
      .catch(() => {});
  }, [showRemoteModal, backendUrl, remotePreviewTarget]);

  useEffect(() => {
    setConfig(null);
    setThemes([]);
    setSchedule([]);
    setBibles([]);
    setBackgrounds([]);
    setCategories([]);
    setRemoteInfo(null);
    setActiveSong(null);
    setActiveSlides([]);
    refreshBootstrap().catch(() => {});
  }, [backendUrl]);

  useEffect(() => {
    const id = window.setInterval(
      () =>
        setMonitorClock(
          new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        ),
      15000
    );
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (liveSchedule) setSchedule(liveSchedule);
  }, [liveSchedule]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setCtxMenu(null);
        setOpenMenu(null);
        sendCommand({ action: "close_presentation" });
        return;
      }
      const el = document.activeElement as HTMLElement | null;
      const inInput =
        el &&
        (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable);
      if (workspaceModeRef.current === "broadcast") return;
      if (inInput) return;

      if (e.key === "PageUp" || e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        sendCommand({ action: e.shiftKey ? "prev_stanza" : "prev_slide" });
      } else if (e.key === "PageDown" || e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        sendCommand({ action: e.shiftKey ? "next_stanza" : "next_slide" });
      } else if (e.key === " " && el?.tagName !== "BUTTON" && el?.tagName !== "A") {
        e.preventDefault();
        sendCommand({ action: e.shiftKey ? "prev_slide" : "next_slide" });
      } else if (e.key === "t" || e.key === "T") {
        sendCommand({ action: "theme_only_toggle" });
      } else if (e.key === "b" || e.key === "B") {
        sendCommand({ action: "blank_toggle" });
      } else if ((e.key === "c" || e.key === "C") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const song = activeSongRef.current;
        const slides = activeSlidesRef.current;
        if (song && slides.length > 0) {
          const chorusSlide =
            slides.find((sl) => /\bchorus\b/i.test(sl.stanza_label ?? "")) ??
            slides.find((sl) => /\bpallavi\b/i.test(sl.stanza_label ?? "")) ??
            slides.find((sl) => /^\[?\s*(?:chorus|pallavi)\b/i.test(sl.primary.trim()));
          if (chorusSlide) {
            e.preventDefault();
            apiJson("/api/present/song", "POST", {
              song_id: song.id,
              slide_idx: chorusSlide.index,
            }).catch(() => {});
          }
        }
      }
    }
    function closePopups() {
      setCtxMenu(null);
      setOpenMenu(null);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("click", closePopups);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("click", closePopups);
    };
  }, [sendCommand]);

  const biblesKey = bibles.map((b) => b.id).join(",");

  useEffect(() => {
    if (!config) return;
    if (bibles.length === 0) {
      setChapterPrimary([]);
      setChapterSecondary([]);
      return;
    }
    apiGet<{ primary: BibleVerseRow[]; secondary: BibleVerseRow[] }>(
      `/api/bible/chapter?book=${selBook}&chapter=${selChapter}`
    )
      .then((res) => {
        setChapterPrimary(res.primary || []);
        setChapterSecondary(res.secondary || []);
      })
      .catch(() => {});
  }, [selBook, selChapter, config?.version1_id, config?.version2_id, biblesKey]);

  useEffect(() => {
    apiGet<string[]>(`/api/songs/tags?cat=${encodeURIComponent(songCat)}`)
      .then(setTags)
      .catch(() => {});
  }, [songCat]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({ mode: songMode, limit: "350" });
      if (songCat) qs.set("cat", songCat);
      if (songTag) qs.set("tag", songTag);
      if (songQ.trim()) qs.set("q", songQ.trim());
      apiGet<SongSummary[]>(`/api/songs?${qs.toString()}`)
        .then(setSongsList)
        .catch(() => {});

      if (songQ.trim().length >= 2) {
        apiGet<string[]>(`/api/songs/suggest?q=${encodeURIComponent(songQ.trim())}`)
          .then(setSongSuggestions)
          .catch(() => {});
      } else {
        setSongSuggestions([]);
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [songCat, songTag, songMode, songQ]);

  useEffect(() => {
    if (!activeSong) return;
    apiGet<SongSlidePair[]>(`/api/songs/${activeSong.id}/slides`)
      .then(setActiveSlides)
      .catch(() => {});
  }, [activeSong?.id, configCommitTick]);

  useEffect(() => {
    const mode = snapshot?.presentation.mode;
    if (!snapshot?.presentation.is_live || !mode || mode.type !== "lyrics") {
      lastSyncedLiveSongRef.current = null;
      return;
    }
    const liveSongId = mode.song_id;
    const isNewLiveSong = lastSyncedLiveSongRef.current !== liveSongId;
    if (isNewLiveSong) {
      lastSyncedLiveSongRef.current = liveSongId;
      setLeftTab("songs");
      setRightTab("lyrics");
    }
    if (activeSongRef.current?.id !== liveSongId) {
      let cancelled = false;
      Promise.all([
        apiGet<SongRecord>(`/api/songs/${liveSongId}`),
        apiGet<SongSlidePair[]>(`/api/songs/${liveSongId}/slides`),
      ])
        .then(([song, slides]) => {
          if (cancelled) return;
          setActiveSong(song);
          setActiveSlides(slides);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }
  }, [
    snapshot?.presentation.is_live,
    snapshot?.presentation.mode.type,
    snapshot?.presentation.mode.type === "lyrics" ? snapshot.presentation.mode.song_id : null,
  ]);

  useEffect(() => {
    if (schedule.length === 0) {
      if (selScheduleIdx !== 0) setSelScheduleIdx(0);
    } else if (selScheduleIdx >= schedule.length) {
      setSelScheduleIdx(schedule.length - 1);
    }
  }, [schedule.length, selScheduleIdx]);

  useEffect(() => {
    const item = schedule[selScheduleIdx];
    if (!item) {
      setSchedulePreviewText("Select a schedule item to preview verses or lyrics.");
      return;
    }
    let cancelled = false;
    if (item.kind === "note") {
      setSchedulePreviewText(`${item.title}\n\n${item.body}`);
    } else if (item.kind === "media") {
      setSchedulePreviewText(`Media: ${item.title}\n${item.asset_url}`);
    } else if (item.kind === "verse") {
      apiGet<{ primary: BibleVerseRow[] }>(
        `/api/bible/chapter?book=${item.book}&chapter=${item.chapter}`
      )
        .then((res) => {
          if (cancelled) return;
          const row = res.primary.find((r) => r.verse === item.verse);
          setSchedulePreviewText(row ? `${item.label}\n\n${row.word}` : item.label);
        })
        .catch(() => {
          if (!cancelled) setSchedulePreviewText(item.label);
        });
    } else {
      apiGet<SongRecord>(`/api/songs/${item.song_id}`)
        .then((s) => {
          if (cancelled) return;
          const primary = decodeVvMarkupToText(s.lyrics);
          const secondary = s.lyrics2 ? decodeVvMarkupToText(s.lyrics2) : "";
          setSchedulePreviewText(
            secondary
              ? `${s.name}${s.title2 ? ` (${s.title2})` : ""}\n\n${primary}\n\n--- Secondary ---\n${secondary}`
              : `${s.name}${s.title2 ? ` (${s.title2})` : ""}\n\n${primary}`
          );
        })
        .catch(() => {
          if (!cancelled) setSchedulePreviewText(item.title);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [selScheduleIdx, schedule]);

  async function saveConfig(
    nextOrUpdater: AppConfig | ((prev: AppConfig) => AppConfig)
  ): Promise<AppConfig> {
    const base = configRef.current;
    const next =
      typeof nextOrUpdater === "function"
        ? base
          ? nextOrUpdater(base)
          : null
        : nextOrUpdater;
    if (!next) {
      throw new Error("Config not initialized yet");
    }
    configRef.current = next;
    setConfig(next);
    const pending = configSaveQueueRef.current.then(() =>
      apiJson<AppConfig>("/api/config", "PUT", next)
    );
    configSaveQueueRef.current = pending.catch(() => {});
    const saved = await pending;
    if (configRef.current === next) {
      configRef.current = saved;
      setConfig(saved);
    }
    setConfigCommitTick((t) => t + 1);
    return saved;
  }

  async function saveThemesAndKeep(
    updatedOrFn: ThemePreset[] | ((prev: ThemePreset[]) => ThemePreset[]),
    quiet = false
  ): Promise<void> {
    const base = themesRef.current;
    const next = typeof updatedOrFn === "function" ? updatedOrFn(base) : updatedOrFn;
    themesRef.current = next;
    setThemes(next);
    const pending = themeSaveQueueRef.current.then(() =>
      apiJson<ThemePreset[]>("/api/themes", "PUT", next)
    );
    themeSaveQueueRef.current = pending.catch(() => {});
    const saved = await pending;
    if (themesRef.current === next) {
      themesRef.current = saved;
      setThemes(saved);
    }
    if (!quiet) notify("Themes saved");
  }

  async function saveObs(obs: ObsSettings) {
    const saved = await apiJson<ObsSettings>("/api/obs", "PUT", obs);
    setConfig((prev) => {
      const next = prev ? { ...prev, obs: saved } : prev;
      configRef.current = next;
      return next;
    });
    notify("OBS settings saved");
  }

  async function presentVerse(book: number, chapter: number, verse: number) {
    setSelBook(book);
    setSelChapter(chapter);
    setSelVerse(verse);
    await apiJson("/api/present/verse", "POST", { book, chapter, verse });
    const bName = BIBLE_BOOKS.find((b) => b.number === book)?.name || `Book ${book}`;
    const label = `${bName} ${chapter}:${verse}`;
    setRecentVerses((prev) => [
      { book, chapter, verse, label },
      ...prev.filter((r) => !(r.book === book && r.chapter === chapter && r.verse === verse)).slice(0, 9),
    ]);
  }

  async function openRelatedVerses(book: number, chapter: number, verse: number) {
    const bName = BIBLE_BOOKS.find((b) => b.number === book)?.name || `Book ${book}`;
    const items = await apiGet<CrossReferenceItem[]>(
      `/api/bible/crossref?book=${book}&chapter=${chapter}&verse=${verse}`
    ).catch(() => []);
    setRelatedModal({
      open: true,
      title: `Related Verses for ${bName} ${chapter}:${verse}`,
      items,
    });
  }

  async function findOrPresentRef(goLive: boolean) {
    if (!refInput.trim()) return;
    try {
      const r = await apiGet<{ book: number; chapter: number; verse: number }>(
        `/api/bible/ref?q=${encodeURIComponent(refInput.trim())}`
      );
      setSelBook(r.book);
      setSelChapter(r.chapter);
      setSelVerse(r.verse);
      setLeftTab("bible");
      setRightTab("verses");
      if (goLive) await presentVerse(r.book, r.chapter, r.verse);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not parse reference");
    }
  }

  async function addRefToSchedule() {
    let b = selBook;
    let c = selChapter;
    let v = selVerse;
    if (refInput.trim()) {
      try {
        const r = await apiGet<{ book: number; chapter: number; verse: number }>(
          `/api/bible/ref?q=${encodeURIComponent(refInput.trim())}`
        );
        b = r.book;
        c = r.chapter;
        v = r.verse;
      } catch {
        // Use current selection
      }
    }
    const bName = BIBLE_BOOKS.find((x) => x.number === b)?.name || `Book ${b}`;
    const item: ScheduleItem = {
      kind: "verse",
      id: `v-${Date.now()}`,
      book: b,
      chapter: c,
      verse: v,
      label: `${bName} ${c}:${v}`,
    };
    await saveScheduleList([...schedule, item]);
    notify(`${item.label} added to schedule`);
  }

  async function runBibleSearch(phraseOverride?: string) {
    const query = (phraseOverride ?? bibleSearchQ).trim();
    if (!query) return;
    setBibleSearchQ(query);
    setRightTab("search");
    const vid = bibleSearchSecondary && config?.version2_id ? config.version2_id : config?.version1_id;
    const qs = new URLSearchParams({
      q: query,
      any_word: String(bibleSearchStyle === "contains"),
    });
    if (vid) qs.set("version_id", String(vid));
    if (bibleSearchBook > 0) qs.set("book", String(bibleSearchBook));
    const hits = await apiGet<BibleSearchHit[]>(`/api/bible/search?${qs.toString()}`);
    setBibleHits(hits);
  }

  async function openSong(songId: number, autoPresentFirst = false) {
    const [song, slides] = await Promise.all([
      apiGet<SongRecord>(`/api/songs/${songId}`),
      apiGet<SongSlidePair[]>(`/api/songs/${songId}/slides`),
    ]);
    setActiveSong(song);
    setActiveSlides(slides);
    setLeftTab("songs");
    setRightTab("lyrics");
    if (autoPresentFirst && slides.length > 0) {
      await apiJson("/api/present/song", "POST", { song_id: songId, slide_idx: 0 });
    }
  }

  async function deleteActiveSong(songId: number) {
    if (!window.confirm("Delete selected song?")) return;
    await apiJson(`/api/songs/${songId}`, "DELETE");
    if (activeSong?.id === songId) {
      setActiveSong(null);
      setActiveSlides([]);
    }
    notify("Song deleted");
    const list = await apiGet<SongSummary[]>("/api/songs?limit=350");
    setSongsList(list);
  }

  async function deleteCurrentSongCategory() {
    if (!songCat) {
      notify("Select a song category first");
      return;
    }
    if (!window.confirm(`Delete all songs in "${songCat}"?`)) return;
    await apiJson(`/api/songs/category/${encodeURIComponent(songCat)}`, "DELETE");
    setSongCat("");
    const [cats, list] = await Promise.all([
      apiGet<string[]>("/api/songs/categories"),
      apiGet<SongSummary[]>("/api/songs?limit=350"),
    ]);
    setCategories(cats);
    setSongsList(list);
    notify(`Deleted category "${songCat}"`);
  }

  async function importSongsXml(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await apiJson<{ imported: number }>("/api/songs/import-xml", "POST", { text });
    notify(`Imported ${res.imported} songs`);
    const [cats, list] = await Promise.all([
      apiGet<string[]>("/api/songs/categories"),
      apiGet<SongSummary[]>("/api/songs?limit=350"),
    ]);
    setCategories(cats);
    setSongsList(list);
    e.target.value = "";
  }

  async function exportSongsXml() {
    const res = await apiFetch(
      `/api/songs/export-xml${songCat ? `?cat=${encodeURIComponent(songCat)}` : ""}`
    );
    const blob = new Blob([await res.text()], { type: "application/xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = songCat ? `glorycast_${songCat}.xml` : "glorycast_songs.xml";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function exportChordsFile() {
    const res = await apiFetch("/api/chords/export");
    const blob = new Blob([await res.text()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "glorycast_chords.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function saveScheduleList(next: ScheduleItem[]) {
    const saved = await apiJson<ScheduleItem[]>("/api/schedule", "PUT", next);
    setSchedule(saved);
  }

  async function moveSchedule(idx: number, delta: number) {
    const target = idx + delta;
    if (target < 0 || target >= schedule.length) return;
    const copy = [...schedule];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    await saveScheduleList(copy);
    setSelScheduleIdx(target);
  }

  async function runScheduleCue(item: ScheduleItem) {
    if (item.kind === "verse") {
      setRightTab("verses");
      await presentVerse(item.book, item.chapter, item.verse);
    } else if (item.kind === "song") {
      await openSong(item.song_id, true);
    } else if (item.kind === "media") {
      await apiJson("/api/present/media", "POST", {
        kind: item.media_kind,
        asset_url: item.asset_url,
        fit_contain: true,
      });
    } else {
      sendCommand({ action: "update_stage", alert_message: `${item.title}: ${item.body}` });
    }
  }

  async function importLibraryFolderPrompt() {
    const folder = window.prompt("Enter folder path containing Bibles/Songs/Media to import into GloryCast:");
    if (!folder || !folder.trim()) return;
    try {
      const rep = await apiJson<{
        bible_versions: number;
        bible_verses: number;
        songs: number;
        chords: number;
      }>("/api/import/folder", "POST", { folder_path: folder.trim() });
      await refreshBootstrap();
      notify(`Imported: ${rep.bible_versions} Bibles, ${rep.songs} songs, ${rep.chords} chords`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Import failed");
    }
  }

  function updateActiveJustification(j: Justification) {
    const verseIdx = config?.active_verse_theme ?? 0;
    const updated = themes.map((th, i) => (i === verseIdx ? { ...th, justification: j } : th));
    saveThemesAndKeep(updated);
  }

  function updateScreens(patch: Partial<ScreenSettings>) {
    if (!config) return;
    const nextScreens: ScreenSettings = {
      ...(config.screens ?? DEFAULT_SCREENS),
      ...patch,
    };
    saveConfig({ ...config, screens: nextScreens });
  }

  function updateStageMonitor(patch: Partial<StageMonitorSettings>) {
    if (!config) return;
    const current = normalizeStageMonitorSettings(
      config.stage_monitor,
      snapshot?.stage.show_time,
      snapshot?.stage.green_screen
    );
    saveConfig({ ...config, stage_monitor: normalizeStageMonitorSettings({ ...current, ...patch }) });
  }

  async function openDisplayWindow(kind: NativeWindowKind) {
    const targetUrl = withBackendQuery(`/${kind}`);
    try {
      const activeRemote = isRemoteBackend();
      const res = activeRemote
        ? await fetch("/api/windows/open", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ kind, backend_url: getBackendBaseUrl() }),
          }).then(async (r) => {
            if (!r.ok) throw new Error(await r.text());
            return (await r.json()) as { ok: boolean; mode: "native" | "browser" };
          })
        : await apiJson<{ ok: boolean; mode: "native" | "browser" }>(
            "/api/windows/open",
            "POST",
            { kind }
          );
      if (res.mode === "native") return;
      const size = kind === "remote" ? "width=440,height=840" : "width=1280,height=720";
      window.open(targetUrl, `vv_${kind}`, `popup=yes,${size}`);
    } catch {
      window.open(targetUrl, `vv_${kind}`, "popup=yes,width=1280,height=720");
    }
  }

  const bookMeta = BIBLE_BOOKS.find((b) => b.number === selBook) || BIBLE_BOOKS[0];
  const v1Meta = bibles.find((b) => b.id === config?.version1_id);
  const v2Meta = bibles.find((b) => b.id === config?.version2_id);
  const activeVerseThemeObj = themes[config?.active_verse_theme ?? 0];

  let statusText = "";
  if (snapshot?.presentation.is_live) {
    const m = snapshot.presentation.mode;
    if (m.type === "verse") statusText = m.ref_text;
    else if (m.type === "lyrics") {
      const subSuffix =
        (m.obs_sub_count ?? 1) > 1
          ? ` · OBS ${(m.obs_sub_index ?? 0) + 1}/${m.obs_sub_count}`
          : "";
      statusText = `${m.title} (${m.slide_idx + 1}/${m.total_slides}${subSuffix})`;
    }
    else if (m.type === "blank") statusText = "Blank";
    else if (m.type === "logo") statusText = "Logo";
    else statusText = `Media (${m.kind})`;
    if (snapshot.presentation.theme_only) statusText = "Theme Only";
  }

  const remoteTargetUrl = remoteInfo
    ? remotePreviewTarget === "broadcast"
      ? remoteInfo.broadcast_url || `http://${remoteInfo.lan_ip}:${remoteInfo.port}/?mode=broadcast`
      : remotePreviewTarget === "operator"
        ? remoteInfo.operator_url || `http://${remoteInfo.lan_ip}:${remoteInfo.port}/operator`
        : remotePreviewTarget === "overlay"
          ? remoteInfo.overlay_url || `http://${remoteInfo.lan_ip}:${remoteInfo.port}/overlay`
          : remotePreviewTarget === "obs"
            ? remoteInfo.obs_url
            : remotePreviewTarget === "stageview"
              ? `http://${remoteInfo.lan_ip}:${remoteInfo.port}/stageview`
              : remoteInfo.remote_url
    : "";

  const nextPrimaryPreview =
    snapshot?.presentation.mode.type === "verse" || snapshot?.presentation.mode.type === "lyrics"
      ? (snapshot.presentation.mode.primary_next ?? "")
      : "";
  const nextSecondaryPreview =
    snapshot?.presentation.mode.type === "verse" || snapshot?.presentation.mode.type === "lyrics"
      ? (snapshot.presentation.mode.secondary_next ?? "")
      : "";
  const targetMonitorLabel =
    monitors.length > 1
      ? monitors[config?.screens?.main_monitor_index ?? 1]?.name ?? "Display 2"
      : monitors[0]?.name ?? "Main Screen";

  return (
    <div
      data-bs-theme="dark"
      data-gc-theme={uiTheme}
      className="d-flex flex-column vh-100 overflow-hidden gc-app-shell"
    >
      {/* APPLICATION MENU BAR */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="gc-menubar px-2 py-0.5 d-flex align-items-center gap-1 small select-none position-relative"
      >
        {(
          [
            { id: "vv", label: "GloryCast" },
            { id: "edit", label: "Edit" },
            { id: "bible", label: "Bible" },
            { id: "song", label: "Song" },
            { id: "help", label: "Help" },
          ] as const
        ).map((m) => (
          <div key={m.id} className="position-relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === m.id ? null : m.id)}
              className={`gc-menubar-btn ${openMenu === m.id ? "is-open" : ""}`}
            >
              {m.label}
            </button>
            {openMenu === m.id && (
              <div className="dropdown-menu show shadow" style={{ minWidth: "14rem" }}>
                {m.id === "vv" && (
                  <>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        setShowBackendModal(true);
                      }}
                    >
                      Switch Backend PC...
                    </button>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        setShowRemoteModal(true);
                      }}
                    >
                      GloryCast Remote
                    </button>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        setThemeBuilderCtx({
                          open: true,
                          themeIndex:
                            rightTab === "lyrics"
                              ? (config?.active_lyrics_theme ?? 0)
                              : (config?.active_verse_theme ?? 0),
                          sampleKind: rightTab === "lyrics" ? "song" : "dual_verse",
                        });
                      }}
                    >
                      Theme Builder Studio
                    </button>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        importLibraryFolderPrompt();
                      }}
                    >
                      Import Library Folder...
                    </button>
                  </>
                )}
                {m.id === "edit" && config && (
                  <>
                    <div className="dropdown-header py-1 px-2 small text-body-secondary text-uppercase">
                      Dark Theme
                    </div>
                    <button
                      type="button"
                      className={`dropdown-item d-flex align-items-center justify-content-between ${
                        uiTheme === "oled" ? "active" : ""
                      }`}
                      onClick={() => {
                        setOpenMenu(null);
                        switchUiTheme("oled");
                      }}
                    >
                      <span>OLED Black</span>
                      {uiTheme === "oled" && <i className="bi-check2" />}
                    </button>
                    <button
                      type="button"
                      className={`dropdown-item d-flex align-items-center justify-content-between ${
                        uiTheme === "midnight" ? "active" : ""
                      }`}
                      onClick={() => {
                        setOpenMenu(null);
                        switchUiTheme("midnight");
                      }}
                    >
                      <span>Midnight Slate</span>
                      {uiTheme === "midnight" && <i className="bi-check2" />}
                    </button>
                    <div className="dropdown-divider" />
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        setRightTab("screens");
                        setOpenAccordion("obs");
                        setShowObsStudio(true);
                      }}
                    >
                      OBS Overlay Studio Builder
                    </button>
                  </>
                )}
                {m.id === "bible" && (
                  <>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        setShowBibleSelect(true);
                      }}
                    >
                      Select Version
                    </button>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        setBibleManageTab("installed");
                        setShowBibleManage(true);
                      }}
                    >
                      Manage Version
                    </button>
                  </>
                )}
                {m.id === "song" && (
                  <>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        setShowSongEditor({ open: true, song: null });
                      }}
                    >
                      New
                    </button>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        if (activeSong) setShowSongEditor({ open: true, song: activeSong });
                        else notify("Select a song first");
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        if (activeSong) deleteActiveSong(activeSong.id);
                      }}
                    >
                      Delete Selected Song
                    </button>
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        deleteCurrentSongCategory();
                      }}
                    >
                      Delete Selected Category
                    </button>
                    <div className="dropdown-divider" />
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        exportSongsXml();
                      }}
                    >
                      Export Lyrics
                    </button>
                    <label htmlFor="op-import-songs-xml" className="dropdown-item pointer mb-0">
                      Import Lyrics
                      <input
                        id="op-import-songs-xml"
                        aria-label="Import Song Lyrics XML"
                        type="file"
                        accept=".xml"
                        onChange={importSongsXml}
                        className="d-none"
                      />
                    </label>
                    <div className="dropdown-divider" />
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setOpenMenu(null);
                        exportChordsFile();
                      }}
                    >
                      Export Chords
                    </button>
                  </>
                )}
                {m.id === "help" && (
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      setOpenMenu(null);
                      setShowAbout(true);
                    }}
                  >
                    About
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* TOP STUDIO HEADER */}
      <header className="gc-header py-1.5 px-3 shrink-0">
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div className="d-flex align-items-center gap-3 min-w-0">
            <div className="d-flex align-items-center gap-2 shrink-0">
              <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="gcStudioLogoGrad" x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#3b82f6" />
                    <stop offset="100%" stopColor="#6366f1" />
                  </linearGradient>
                </defs>
                <rect x="2" y="2" width="24" height="24" rx="7" fill="url(#gcStudioLogoGrad)" fillOpacity="0.18" stroke="url(#gcStudioLogoGrad)" strokeWidth="1.6" />
                <rect x="6" y="7" width="16" height="10.5" rx="2.2" stroke="#93c5fd" strokeWidth="1.5" />
                <path d="M10.5 21h7M14 17.5V21" stroke="#60a5fa" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M11.4 13.4a3.6 3.6 0 0 1 5.2 0M9.4 11.2a6.4 6.4 0 0 1 9.2 0" stroke="#e0f2fe" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
              <div className="d-flex flex-column">
                <span className="gc-brand-wordmark lh-1">GloryCast</span>
                <span className="gc-brand-sub mt-0.5">Studio</span>
              </div>
            </div>

            <div className="gc-theme-switcher" role="group" aria-label="Workspace Studio Switcher">
              <button
                id="op-mode-scripture"
                type="button"
                onClick={() => setWorkspaceMode("scripture")}
                aria-pressed={workspaceMode === "scripture"}
                className={`gc-theme-pill ${workspaceMode === "scripture" ? "active" : ""}`}
                title="Scripture & Worship Presentation Studio"
              >
                <i className="bi-book me-1" />
                Scripture &amp; Worship
              </button>
              <button
                id="op-mode-broadcast"
                type="button"
                onClick={() => setWorkspaceMode("broadcast")}
                aria-pressed={workspaceMode === "broadcast"}
                className={`gc-theme-pill ${workspaceMode === "broadcast" ? "active" : ""}`}
                title="Berachah Broadcast Overlays (Ticker, Lower-Third, Contact, Banner)"
              >
                <i className="bi-broadcast me-1" />
                Broadcast Overlays
              </button>
            </div>

            <div className="gc-pill-group" role="group" aria-label="Broadcast Transport Controls">
              <button
                type="button"
                onClick={() => sendCommand({ action: "blank_toggle" })}
                className={`gc-transport-btn ${
                  snapshot?.presentation.mode.type === "blank" && snapshot.presentation.is_live
                    ? "is-warn-active"
                    : ""
                }`}
                title="Blank Presentation (B)"
              >
                <i className="bi-tv" />
                <span className="d-none d-xl-inline">Blank</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ action: "logo_present" })}
                className={`gc-transport-btn ${
                  snapshot?.presentation.mode.type === "logo" && snapshot.presentation.is_live
                    ? "is-active"
                    : ""
                }`}
                title="Logo Presentation"
              >
                <i className="bi-fullscreen" />
                <span className="d-none d-xl-inline">Logo</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ action: "close_presentation" })}
                className="gc-transport-btn is-danger"
                title="Close Main Presentation (Esc)"
              >
                <i className="bi-x-square" />
                <span className="d-none d-xxl-inline">Close Main</span>
              </button>
              <button
                type="button"
                onClick={() => apiJson("/api/aux", "DELETE")}
                className="gc-transport-btn is-danger"
                title="Close Aux Presentation"
              >
                <i className="bi-x-diamond" />
                <span className="d-none d-xxl-inline">Close Aux</span>
              </button>
              <div className="gc-transport-sep" />
              <button
                type="button"
                onClick={() => sendCommand({ action: "prev_slide" })}
                className="gc-transport-btn"
                title="Previous Slide (Left Arrow)"
              >
                <i className="bi-arrow-left-circle" />
                <span className="d-none d-xl-inline">Prev</span>
              </button>
              <button
                type="button"
                onClick={() => sendCommand({ action: "next_slide" })}
                className="gc-transport-btn"
                title="Next Slide (Right Arrow)"
              >
                <span className="d-none d-xl-inline">Next</span>
                <i className="bi-arrow-right-circle" />
              </button>
              <div className="gc-transport-sep" />
              <button
                type="button"
                onClick={() => sendCommand({ action: "theme_only_toggle" })}
                className={`gc-transport-btn ${snapshot?.presentation.theme_only ? "is-active" : ""}`}
                title="Show Theme Only (T)"
              >
                <i className="bi-image" />
                <span className="d-none d-xl-inline">Theme Only</span>
              </button>
            </div>
          </div>

          <div className="d-flex align-items-center gap-2 min-w-0">
            <div className="d-flex align-items-center gap-2 min-w-0 px-2 py-1 gc-elevated">
              <span
                className={`gc-onair-pill ${
                  !connected
                    ? "is-live"
                    : snapshot?.presentation.is_live
                      ? snapshot.presentation.mode.type === "blank" || snapshot.presentation.theme_only
                        ? "is-warn"
                        : "is-live"
                      : "is-standby"
                }`}
              >
                <span
                  className={`gc-live-dot ${
                    !connected
                      ? "is-live"
                      : snapshot?.presentation.is_live
                        ? snapshot.presentation.mode.type === "blank" || snapshot.presentation.theme_only
                          ? "is-warn"
                          : "is-live"
                        : "is-standby"
                  }`}
                />
                {!connected ? "OFFLINE" : snapshot?.presentation.is_live ? "ON AIR" : "STANDBY"}
              </span>
              <span
                className="vv-script-bold text-truncate small gc-tabular"
                style={{ maxWidth: 190 }}
                title={statusText || "Ready"}
              >
                {statusText || "Ready"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowMonitorView((v) => !v)}
              className={`btn btn-sm d-inline-flex align-items-center gap-1 ${
                showMonitorView ? "btn-primary" : "btn-secondary"
              }`}
              title="Toggle Live Monitor View"
            >
              <i className="bi-broadcast" />
              <span>Monitor</span>
            </button>

            <div className="gc-pill-group" role="group" aria-label="Output Windows">
              <button
                type="button"
                onClick={() => openDisplayWindow("projector")}
                className="gc-transport-btn"
                title="Open Main Presentation Window"
                aria-label="Open Main Presentation Window"
              >
                <i className="bi-display" />
              </button>
              <button
                id="op-hdr-obs-studio"
                type="button"
                onClick={() => setShowObsStudio(true)}
                className="gc-transport-btn gc-tabular"
                title="Open OBS Overlay Studio Builder"
                aria-label="Open OBS Overlay Studio Builder"
              >
                <i className="bi-sliders2" />
                <span>OBS</span>
              </button>
              <button
                id="op-hdr-obs-preview"
                type="button"
                onClick={() => openDisplayWindow("obs")}
                className="gc-transport-btn"
                title="Open Live OBS Overlay Window"
                aria-label="Open Live OBS Overlay Window"
              >
                <i className="bi-box-arrow-up-right" />
              </button>
              <button
                type="button"
                onClick={() => setShowRemoteModal(true)}
                className="gc-transport-btn"
                title="Phone Remote Setup"
                aria-label="Phone Remote Setup"
              >
                <i className="bi-wifi" />
              </button>
              <button
                id="op-hdr-backend"
                type="button"
                onClick={() => setShowBackendModal(true)}
                className={`gc-transport-btn gc-tabular ${backendUrl ? "is-active" : ""}`}
                title={
                  backendUrl
                    ? `Connected to Backend PC: ${backendUrl}`
                    : "Using Local PC Backend (click to connect to another PC)"
                }
                aria-label="Switch Backend PC"
              >
                <i className="bi-hdd-network" />
                <span className="d-none d-xl-inline">{formatBackendLabel(backendUrl)}</span>
              </button>
            </div>

            <div className="gc-theme-switcher" role="group" aria-label="Dark Theme Switcher">
              <button
                type="button"
                onClick={() => switchUiTheme("oled")}
                aria-pressed={uiTheme === "oled"}
                className={`gc-theme-pill ${uiTheme === "oled" ? "active" : ""}`}
                title="Pure OLED Black Theme"
              >
                OLED
              </button>
              <button
                type="button"
                onClick={() => switchUiTheme("midnight")}
                aria-pressed={uiTheme === "midnight"}
                className={`gc-theme-pill ${uiTheme === "midnight" ? "active" : ""}`}
                title="Midnight Sanctuary Slate Theme"
              >
                Midnight
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* MAIN WORKSPACE */}
      {workspaceMode === "broadcast" ? (
        <div className="flex-grow-1 overflow-auto min-h-0">
          <Suspense fallback={<div className="p-4 text-body-secondary">Loading Broadcast Overlays Studio...</div>}>
            <BroadcastStudioApp embedded />
          </Suspense>
        </div>
      ) : (
        <div className="container-fluid flex-grow-1 overflow-hidden py-2 px-2.5">
        <div className="row h-100 g-2">
          {/* LEFT COLUMN (365px .lefttabcss) */}
          <div className="col-12 col-lg-auto vv_mainlefttab lefttabcss d-flex flex-column h-100" style={{ width: "365px" }}>
            <ul className="nav gc-nav-pills" id="MainLeftTab" role="tablist">
              <li className="nav-item flex-fill text-center" role="presentation">
                <button
                  type="button"
                  role="tab"
                  aria-selected={leftTab === "bible"}
                  className={`nav-link w-100 ${leftTab === "bible" ? "active" : ""}`}
                  onClick={() => {
                    setLeftTab("bible");
                    setRightTab("verses");
                  }}
                >
                  <i className="bi-book me-1.5" />
                  BIBLE
                </button>
              </li>
              <li className="nav-item flex-fill text-center" role="presentation">
                <button
                  type="button"
                  role="tab"
                  aria-selected={leftTab === "songs"}
                  className={`nav-link w-100 ${leftTab === "songs" ? "active" : ""}`}
                  onClick={() => {
                    setLeftTab("songs");
                    setRightTab("lyrics");
                  }}
                >
                  <i className="bi-music-note-list me-1.5" />
                  SONGS
                </button>
              </li>
            </ul>

            <div className="gc-tab-pane flex-grow-1 overflow-hidden p-2 d-flex flex-column">
              {/* BIBLE TAB (BibleTab.html) */}
              {leftTab === "bible" && config && (
                <div className="container-fluid h-100 d-flex flex-column px-1">
                  <div className="row py-1 g-1 align-items-center">
                    <div className="col-7">
                      <input
                        id="op-bible-ref-input"
                        aria-label="Bible Reference"
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="Reference Psa 23 1"
                        value={refInput}
                        onChange={(e) => setRefInput(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && findOrPresentRef(true)}
                      />
                    </div>
                    <div className="col-5 text-end">
                      <div className="btn-group btn-group-sm">
                        <button
                          type="button"
                          className="btn btn-primary"
                          title="Find Reference"
                          aria-label="Find Reference"
                          onClick={() => findOrPresentRef(false)}
                        >
                          <i className="bi-search" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          title="Present Reference"
                          aria-label="Present Reference"
                          onClick={() => findOrPresentRef(true)}
                        >
                          <i className="bi-tv" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          title="Schedule Reference"
                          aria-label="Schedule Reference"
                          onClick={addRefToSchedule}
                        >
                          <i className="bi-bookmark-plus" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Quick Translation Switcher */}
                  <div className="row py-1 g-1">
                    <div className="col-6">
                      <select
                        id="op-bible-version1"
                        aria-label="Primary Bible Version"
                        className="form-select form-select-sm"
                        value={config.version1_id}
                        onChange={(e) =>
                          saveConfig({ ...config, version1_id: Number(e.target.value) })
                        }
                      >
                        {bibles.map((b) => (
                          <option key={b.id} value={b.id}>
                            1: {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-6">
                      <select
                        id="op-bible-version2"
                        aria-label="Secondary Bible Version"
                        className="form-select form-select-sm"
                        value={config.version2_id ?? ""}
                        onChange={(e) =>
                          saveConfig({
                            ...config,
                            version2_id: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                      >
                        <option value="">2: (None)</option>
                        {bibles.map((b) => (
                          <option key={b.id} value={b.id}>
                            2: {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* BOOK / CHAPTER / VERSE selectors */}
                  <div className="row py-1 g-1 flex-grow-1 overflow-hidden">
                    <div className="col-6 d-flex flex-column h-100">
                      <label htmlFor="bookList" className="form-label mb-1 small fw-semibold">
                        BOOK
                      </label>
                      <select
                        className="form-select flex-grow-1"
                        size={18}
                        id="bookList"
                        value={selBook}
                        onChange={(e) => {
                          setSelBook(Number(e.target.value));
                          setSelChapter(1);
                          setSelVerse(1);
                          setRightTab("verses");
                        }}
                      >
                        {BIBLE_BOOKS.map((b, idx) => (
                          <option key={b.number} value={b.number}>
                            {config.book_selection_in_english ? b.name : v1Meta?.booknames[idx] || b.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-3 d-flex flex-column h-100">
                      <label htmlFor="chapterList" className="form-label mb-1 small fw-semibold text-center">
                        CHAPTER
                      </label>
                      <select
                        className="form-select selectCenter gc-tabular flex-grow-1"
                        size={18}
                        id="chapterList"
                        value={selChapter}
                        onChange={(e) => {
                          setSelChapter(Number(e.target.value));
                          setSelVerse(1);
                          setRightTab("verses");
                        }}
                      >
                        {bookMeta.chapterVerses.map((_, i) => (
                          <option key={i + 1} value={i + 1}>
                            {i + 1}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-3 d-flex flex-column h-100">
                      <label htmlFor="verseList" className="form-label mb-1 small fw-semibold text-center">
                        VERSE
                      </label>
                      <select
                        className="form-select selectCenter gc-tabular flex-grow-1"
                        size={18}
                        id="verseList"
                        value={selVerse}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setSelVerse(v);
                          setRightTab("verses");
                          presentVerse(selBook, selChapter, v);
                        }}
                      >
                        {Array.from(
                          { length: bookMeta.chapterVerses[selChapter - 1] || 1 },
                          (_, i) => i + 1
                        ).map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* RECENT */}
                  <div className="row py-1">
                    <div className="col">
                      <label htmlFor="recentSel" className="form-label mb-1 small fw-semibold">
                        RECENT
                      </label>
                      <select
                        className="form-select form-select-sm"
                        size={3}
                        id="recentSel"
                        onChange={(e) => {
                          const rec = recentVerses[Number(e.target.value)];
                          if (rec) {
                            setRightTab("verses");
                            presentVerse(rec.book, rec.chapter, rec.verse);
                          }
                        }}
                      >
                        {recentVerses.map((r, i) => (
                          <option key={`${r.label}-${i}`} value={i}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Bottom Bible Search */}
                  <div className="row py-1 g-1 align-items-center">
                    <div className="col-9">
                      <input
                        id="op-quick-bible-search"
                        aria-label="Quick Bible Search"
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="Bible Search"
                        value={quickBibleSearch}
                        onChange={(e) => setQuickBibleSearch(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && runBibleSearch(quickBibleSearch)}
                      />
                    </div>
                    <div className="col-3">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm w-100"
                        title="Bible Search"
                        aria-label="Run Quick Bible Search"
                        onClick={() => runBibleSearch(quickBibleSearch)}
                      >
                        <i className="bi-search" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* SONGS TAB (SongTab.html) */}
              {leftTab === "songs" && (
                <div className="container-fluid h-100 d-flex flex-column px-1">
                  <div className="row py-1 g-2">
                    <div className="col-6">
                      <label htmlFor="op-song-category" className="form-label mb-1 small fw-semibold">CATEGORY</label>
                      <select
                        id="op-song-category"
                        className="form-select form-select-sm"
                        value={songCat}
                        onChange={(e) => {
                          setSongCat(e.target.value);
                          setSongTag("");
                        }}
                      >
                        <option value="">ALL</option>
                        {categories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-6">
                      <label htmlFor="op-song-tag" className="form-label mb-1 small fw-semibold">TAGS</label>
                      <select
                        id="op-song-tag"
                        className="form-select form-select-sm"
                        value={songTag}
                        onChange={(e) => setSongTag(e.target.value)}
                      >
                        <option value="">ALL</option>
                        {tags.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="row py-2 g-1 align-items-center">
                    <div className="col-7">
                      <input
                        id="op-song-search"
                        aria-label="Search Songs"
                        type="search"
                        className="form-control form-control-sm"
                        placeholder="Search Song"
                        value={songQ}
                        onChange={(e) => setSongQ(e.target.value)}
                      />
                    </div>
                    <div className="col-5 text-end">
                      <div className="btn-group btn-group-sm">
                        <button
                          type="button"
                          className={`btn ${songMode === "all" ? "btn-primary" : "btn-secondary"}`}
                          title="Search Within Song"
                          aria-label="Search Within Song"
                          onClick={() => setSongMode(songMode === "all" ? "title" : "all")}
                        >
                          <i className="bi-search" />
                        </button>
                        <button
                          type="button"
                          className={`btn ${songMode === "author" ? "btn-primary" : "btn-secondary"}`}
                          title="Search By Author"
                          aria-label="Search By Author"
                          onClick={() => setSongMode(songMode === "author" ? "all" : "author")}
                        >
                          <i className="bi-person" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          title="Add Song"
                          aria-label="Add Song"
                          onClick={() => setShowSongEditor({ open: true, song: null })}
                        >
                          <i className="bi-plus-lg" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="songSuggestionHeight rounded mb-2">
                    {songSuggestions.length === 0 ? (
                      <span className="small text-body-secondary fw-normal">
                        {songsList.length} songs
                      </span>
                    ) : (
                      <div className="d-flex flex-wrap gap-1">
                        {songSuggestions.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setSongQ(s)}
                            className="btn btn-outline-primary btn-sm py-0 px-2"
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="songTitleListHeight rounded flex-grow-1 overflow-auto">
                    <div className="list-group list-group-flush" id="songtitlelist">
                      {songsList.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => openSong(s.id, false)}
                          onDoubleClick={() => openSong(s.id, true)}
                          className={`list-group-item list-group-item-action text-start py-2 ${
                            activeSong?.id === s.id ? "active" : ""
                          }`}
                        >
                          <div
                            style={{
                              fontFamily: `"${s.font || "Baloo Thambi"}", "Noto Sans Tamil", sans-serif`,
                              fontWeight: 700,
                            }}
                            className="text-truncate"
                          >
                            {s.name}
                          </div>
                          {s.title2 && (
                            <div className="small opacity-75 text-truncate vv-script-bold">
                              {s.title2}
                            </div>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN (MainRightTab.html) */}
          <div className="col vv_mainrighttab d-flex flex-column h-100 overflow-hidden">
            <ul className="nav gc-nav-pills" id="MainRightTab" role="tablist">
              {(
                [
                  { id: "verses", label: "VERSES", icon: "bi-journal-text" },
                  { id: "lyrics", label: "LYRICS", icon: "bi-music-note-beamed" },
                  { id: "search", label: "SEARCH", icon: "bi-search" },
                  { id: "schedule", label: "SCHEDULE", icon: "bi-calendar3" },
                  { id: "media", label: "MEDIA", icon: "bi-images" },
                  { id: "screens", label: "SCREENS", icon: "bi-display" },
                ] as const
              ).map((t) => (
                <li className="nav-item" role="presentation" key={t.id}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === t.id}
                    className={`nav-link ${rightTab === t.id ? "active" : ""}`}
                    onClick={() => {
                      setRightTab(t.id);
                      if (t.id === "verses") setLeftTab("bible");
                      if (t.id === "lyrics") setLeftTab("songs");
                    }}
                  >
                    <i className={`${t.icon} me-1.5`} />
                    {t.label}
                    {t.id === "schedule" && schedule.length > 0 && (
                      <span className="badge text-bg-info ms-1.5 gc-tabular" style={{ fontSize: "0.65rem" }}>
                        {schedule.length}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>

            <div className="gc-tab-pane flex-grow-1 overflow-auto p-3">
              {/* 1. VERSES TAB (VersesTab.html) */}
              {rightTab === "verses" && bibles.length === 0 && (
                <div
                  id="gc-empty-bible-onboarding"
                  className="card border-secondary-subtle my-2 mx-auto"
                  style={{ maxWidth: "680px" }}
                >
                  <div className="card-body p-4">
                    <div className="d-flex align-items-center gap-2 mb-2">
                      <i className="bi-book-half fs-4 text-primary" />
                      <h5 className="card-title mb-0">
                        Welcome to GloryCast &mdash; Install Your First Bible
                      </h5>
                    </div>
                    <p className="card-text small text-body-secondary mb-3">
                      Your local library has no Bible translations installed yet. Install a bundled
                      Bible from the GitHub repository catalog, or import a local{" "}
                      <code>.db</code> / <code>.zip</code> / <code>.xml</code> file.
                    </p>
                    <div className="d-flex flex-wrap gap-2">
                      <button
                        id="gc-quick-install-kjv"
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={installingStarterBible}
                        onClick={quickInstallStarterBible}
                      >
                        <i className="bi-cloud-download me-1" />
                        {installingStarterBible
                          ? "Installing KJV Bible..."
                          : "Install Free KJV Bible (1-Click)"}
                      </button>
                      <button
                        id="gc-browse-bible-catalog"
                        type="button"
                        className="btn btn-outline-primary btn-sm"
                        disabled={installingStarterBible}
                        onClick={() => {
                          setBibleManageTab("download");
                          setShowBibleManage(true);
                        }}
                      >
                        <i className="bi-globe2 me-1" />
                        Browse 35+ Bibles (VerseVIEW Catalog)
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {rightTab === "verses" && bibles.length > 0 && (
                <div className="verses-tab-pane">
                  <table className="table align-middle">
                    <thead className="sticky-top gc-table-head">
                      <tr>
                        <th scope="col" style={{ width: "74px" }}>Verse</th>
                        <th scope="col">{v1Meta?.name || "Primary"}</th>
                        {config?.version2_id && (
                          <th scope="col">{v2Meta?.name || "Secondary"}</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {chapterPrimary.map((row) => {
                        const sec = chapterSecondary.find((s) => s.verse === row.verse);
                        const isLive =
                          snapshot?.presentation.mode.type === "verse" &&
                          snapshot.presentation.mode.book === row.book &&
                          snapshot.presentation.mode.chapter === row.chapter &&
                          snapshot.presentation.mode.verse === row.verse;
                        return (
                          <tr
                            key={row.verse}
                            className={isLive ? "verseHighlightRow" : ""}
                            onClick={() => presentVerse(row.book, row.chapter, row.verse)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setCtxMenu({
                                x: Math.min(e.clientX, window.innerWidth - 210),
                                y: Math.min(e.clientY, window.innerHeight - 130),
                                book: row.book,
                                chapter: row.chapter,
                                verse: row.verse,
                                primaryText: row.word,
                                secondaryText: sec?.word || "",
                              });
                            }}
                          >
                            <th scope="row">
                              <button
                                type="button"
                                className={`btn btn-sm gc-tabular ${isLive ? "btn-primary" : "btn-secondary"}`}
                                title="Present & Related Verses"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  presentVerse(row.book, row.chapter, row.verse);
                                }}
                              >
                                <i className="bi-journals me-1" />
                                {row.verse}
                              </button>
                            </th>
                            <td
                              className="primaryBibleClass"
                              style={{
                                fontFamily: `"${v1Meta?.selected_font || "Baloo Thambi"}", "Noto Sans Tamil", sans-serif`,
                                fontWeight: 700,
                              }}
                            >
                              {row.word}
                            </td>
                            {config?.version2_id && (
                              <td
                                className="secondaryBibleClass"
                                style={{
                                  fontFamily: `"${v2Meta?.selected_font || "Baloo Thambi"}", "Noto Sans Tamil", sans-serif`,
                                  fontWeight: 700,
                                }}
                              >
                                {sec?.word || ""}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 2. LYRICS TAB (SongLyricsTab.html) */}
              {rightTab === "lyrics" && (
                <div className="container-fluid">
                  {config && (
                    <Suspense fallback={null}>
                      <LyricsCustomizerPanel
                        config={config}
                        themes={themes}
                        fonts={fontsList}
                        backgrounds={backgrounds}
                        expanded={showLyricsCustomizer}
                        onToggleExpanded={() => setShowLyricsCustomizer((v) => !v)}
                        onSaveConfig={saveConfig}
                        onSaveThemes={saveThemesAndKeep}
                        onOpenThemeBuilder={(themeIndex) =>
                          setThemeBuilderCtx({
                            open: true,
                            themeIndex,
                            sampleKind: "song",
                          })
                        }
                      />
                    </Suspense>
                  )}
                  {activeSong ? (
                    <>
                      <div className="row py-2">
                        <div className="col-8">
                          <div
                            className="fw-bold fs-5"
                            style={{
                              fontFamily: `"${activeSong.font || "Baloo Thambi"}", "Noto Sans Tamil", sans-serif`,
                            }}
                          >
                            {activeSong.name}
                          </div>
                          {activeSong.title2 && (
                            <div className="fw-bold twenty_percent_smaller text-body-secondary vv-script-bold">
                              {activeSong.title2}
                            </div>
                          )}
                        </div>
                        <div className="col-4 text-end fw-bold text-primary">
                          {activeSong.subcat ? `#${activeSong.subcat}` : ""}
                        </div>
                      </div>

                      <div className="row py-2 align-items-center">
                        <div className="col">
                          <div className="btn-group btn-group-sm" role="group">
                            <button
                              type="button"
                              className="btn btn-primary"
                              title="Edit Song"
                              onClick={() => setShowSongEditor({ open: true, song: activeSong })}
                            >
                              <i className="bi-pencil" />
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary"
                              title="Add Song to Schedule"
                              onClick={async () => {
                                await saveScheduleList([
                                  ...schedule,
                                  {
                                    kind: "song",
                                    id: `s-${Date.now()}`,
                                    song_id: activeSong.id,
                                    title: activeSong.name,
                                  },
                                ]);
                                notify("Song added to schedule");
                              }}
                            >
                              <i className="bi-bookmark-plus" />
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary"
                              title="Chords"
                              onClick={() => setShowChordsModal(true)}
                            >
                              <i className="bi-music-note" />
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger"
                              title="Delete Song"
                              onClick={() => deleteActiveSong(activeSong.id)}
                            >
                              <i className="bi-trash" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Quick Stanza Jump Bar */}
                      {(() => {
                        const stanzaGroups: Array<{
                          label: string;
                          startIndex: number;
                          endIndex: number;
                          isChorus: boolean;
                        }> = [];
                        for (const sl of activeSlides) {
                          const label =
                            sl.stanza_label || (sl.is_title_slide ? "Title" : "");
                          if (!label) continue;
                          const prev = stanzaGroups[stanzaGroups.length - 1];
                          if (prev && prev.label === label && sl.index === prev.endIndex + 1) {
                            prev.endIndex = sl.index;
                          } else {
                            stanzaGroups.push({
                              label,
                              startIndex: sl.index,
                              endIndex: sl.index,
                              isChorus: /\b(?:chorus|pallavi)\b/i.test(label),
                            });
                          }
                        }
                        if (stanzaGroups.length === 0) return null;
                        const firstChorusIdx = stanzaGroups.find((g) => g.isChorus)?.startIndex;
                        const liveSlideIdx =
                          snapshot?.presentation.mode.type === "lyrics" &&
                          snapshot.presentation.mode.song_id === activeSong.id
                            ? snapshot.presentation.mode.slide_idx
                            : -1;
                        return (
                          <div
                            className="gc-elevated p-1.5 mb-2 d-flex flex-wrap align-items-center gap-1"
                            role="toolbar"
                            aria-label="Quick Stanza Jump Bar"
                          >
                            <span
                              className="small fw-semibold px-1 text-body-secondary text-uppercase"
                              style={{ fontSize: "0.68rem", letterSpacing: "0.04em" }}
                            >
                              Jump:
                            </span>
                            {stanzaGroups.map((g) => {
                              const isCurrent =
                                liveSlideIdx >= g.startIndex && liveSlideIdx <= g.endIndex;
                              const isPrimaryChorus = firstChorusIdx === g.startIndex;
                              return (
                                <button
                                  key={`${g.label}-${g.startIndex}`}
                                  type="button"
                                  onClick={() =>
                                    apiJson("/api/present/song", "POST", {
                                      song_id: activeSong.id,
                                      slide_idx: g.startIndex,
                                    })
                                  }
                                  className={`btn btn-sm py-0.5 px-2 d-inline-flex align-items-center gap-1 ${
                                    isCurrent
                                      ? "btn-primary"
                                      : g.isChorus
                                        ? "btn-outline-info"
                                        : "btn-outline-secondary"
                                  }`}
                                  style={{ fontSize: "0.75rem" }}
                                  title={
                                    isPrimaryChorus
                                      ? `Jump to ${g.label} (Shortcut: C)`
                                      : `Jump to ${g.label}`
                                  }
                                >
                                  <span>{g.label}</span>
                                  {isPrimaryChorus && <kbd className="gc-kbd">C</kbd>}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })()}

                      {/* Slide Cards (#ly_slide) */}
                      <div id="ly_slide" className="row g-2 py-2">
                        {activeSlides.map((sl) => {
                          const isLive =
                            snapshot?.presentation.mode.type === "lyrics" &&
                            snapshot.presentation.mode.song_id === activeSong.id &&
                            snapshot.presentation.mode.slide_idx === sl.index;
                          const badgeLabel =
                            sl.stanza_label || (sl.is_title_slide ? "Title" : null);
                          return (
                            <div className="col-12 col-md-6 col-xl-4" key={sl.index}>
                              <div
                                onClick={() =>
                                  apiJson("/api/present/song", "POST", {
                                    song_id: activeSong.id,
                                    slide_idx: sl.index,
                                  })
                                }
                                className={`card h-100 pointer ${
                                  isLive ? "border-primary border-2" : ""
                                }`}
                              >
                                <div
                                  className={`card-header py-1 px-2 d-flex align-items-center justify-content-between gap-1 fw-bold gc-tabular ${
                                    isLive ? "bg-primary text-white" : ""
                                  }`}
                                >
                                  <span>{sl.index + 1}</span>
                                  {badgeLabel && (
                                    <span
                                      className={`badge ${
                                        isLive
                                          ? "bg-white text-primary"
                                          : sl.is_title_slide
                                            ? "bg-warning-subtle text-warning-emphasis border border-warning-subtle"
                                            : "bg-info-subtle text-info-emphasis border border-info-subtle"
                                      }`}
                                      style={{ fontSize: "0.68rem" }}
                                    >
                                      {badgeLabel}
                                    </span>
                                  )}
                                </div>
                                <div className="card-body">
                                  <p
                                    className="card-text mb-1"
                                    style={{
                                      whiteSpace: "pre-wrap",
                                      fontFamily: `"${activeSong.font || "Baloo Thambi"}", "Noto Sans Tamil", sans-serif`,
                                      fontWeight: 700,
                                    }}
                                  >
                                    {sl.primary}
                                  </p>
                                  {sl.secondary && (
                                    <p
                                      className="card-text text-body-secondary small vv-script-bold mb-0 pt-1 border-top"
                                      style={{ whiteSpace: "pre-wrap" }}
                                    >
                                      {sl.secondary}
                                    </p>
                                  )}
                                  {isLive &&
                                    snapshot?.presentation.mode.type === "lyrics" &&
                                    (snapshot.presentation.mode.obs_sub_count ?? 1) > 1 && (
                                      <div
                                        className="d-flex flex-wrap align-items-center gap-1 mt-2 pt-1.5 border-top"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <span className="text-body-secondary fw-semibold" style={{ fontSize: "0.66rem" }}>
                                          OBS:
                                        </span>
                                        <ObsSubPagerPills
                                          subCount={snapshot.presentation.mode.obs_sub_count ?? 1}
                                          subIndex={snapshot.presentation.mode.obs_sub_index ?? 0}
                                          linesPer={Math.max(1, config?.obs.song_max_lines ?? 2)}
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
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {activeSong.tags && (
                        <div className="d-flex flex-wrap gap-1 py-2">
                          {activeSong.tags
                            .split(",")
                            .map((t) => t.trim())
                            .filter(Boolean)
                            .map((tag) => (
                              <span key={tag} className="btn btn-outline-secondary btn-sm disabled">
                                {tag}
                              </span>
                            ))}
                        </div>
                      )}

                      <div className="row py-3 small">
                        <div className="col-4">
                          <div className="fw-bold">Category</div>
                          <div>{activeSong.category}</div>
                        </div>
                        <div className="col-4">
                          <div className="fw-bold">Key</div>
                          <div>{activeSong.key || "-"}</div>
                        </div>
                        <div className="col-4">
                          <div className="fw-bold">Lyrics By</div>
                          <div>{activeSong.copy || "-"}</div>
                        </div>
                      </div>
                      {activeSong.notes && (
                        <div className="small">
                          <div className="fw-bold">Notes</div>
                          <div>{activeSong.notes}</div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-body-secondary py-4">
                      Select a song from the left SONGS tab.
                    </div>
                  )}
                </div>
              )}

              {/* 3. BIBLE SEARCH TAB (BibleSearchTab.html) */}
              {rightTab === "search" && (
                <div className="container-fluid">
                  <div className="row py-2 g-2 align-items-center">
                    <div className="col-6 col-md-5">
                      <input
                        id="op-bible-search-query"
                        aria-label="Enter Bible Search Phrase"
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="Enter Search Phrase"
                        value={bibleSearchQ}
                        onChange={(e) => setBibleSearchQ(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && runBibleSearch()}
                      />
                    </div>
                    <div className="col-auto">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        aria-label="Run Bible Search"
                        onClick={() => runBibleSearch()}
                      >
                        <i className="bi-search" />
                      </button>
                    </div>
                  </div>

                  <div className="accordion my-2">
                    <div className="accordion-item">
                      <h2 className="accordion-header">
                        <button
                          className="accordion-button py-2"
                          type="button"
                        >
                          Search Options
                        </button>
                      </h2>
                      <div className="accordion-collapse collapse show">
                        <div className="accordion-body">
                          <div className="row g-2 py-1">
                            <div className="col-md-4">
                              <select
                                id="op-bible-search-style"
                                aria-label="Bible Search Match Style"
                                className="form-select form-select-sm"
                                value={bibleSearchStyle}
                                onChange={(e) =>
                                  setBibleSearchStyle(e.target.value as "contains" | "exact")
                                }
                              >
                                <option value="contains">Contains</option>
                                <option value="exact">Exact Phrase</option>
                              </select>
                            </div>
                            <div className="col-md-4">
                              <select
                                id="op-bible-search-book"
                                aria-label="Filter Bible Search by Book"
                                className="form-select form-select-sm"
                                value={bibleSearchBook}
                                onChange={(e) => setBibleSearchBook(Number(e.target.value))}
                              >
                                <option value={0}>All Books</option>
                                {BIBLE_BOOKS.map((b) => (
                                  <option key={b.number} value={b.number}>
                                    {b.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                          <div className="row g-2 pt-2">
                            <div className="col-md-4 form-check ms-2">
                              <input
                                className="form-check-input"
                                type="checkbox"
                                id="bs_hl"
                                checked={bibleHighlight}
                                onChange={(e) => setBibleHighlight(e.target.checked)}
                              />
                              <label className="form-check-label small" htmlFor="bs_hl">
                                Highlight Keyword(s)
                              </label>
                            </div>
                            <div className="col-md-4 form-check">
                              <input
                                className="form-check-input"
                                type="checkbox"
                                id="bs_sec"
                                checked={bibleSearchSecondary}
                                onChange={(e) => setBibleSearchSecondary(e.target.checked)}
                              />
                              <label className="form-check-label small" htmlFor="bs_sec">
                                Search the Secondary Version
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="py-1 small fw-semibold">
                    Found {bibleHits.length} matching verse(s)
                  </div>

                  <div className="list-group">
                    {bibleHits.map((h, i) => {
                      const bName =
                        BIBLE_BOOKS.find((b) => b.number === h.book)?.name || `Book ${h.book}`;
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            setRightTab("verses");
                            presentVerse(h.book, h.chapter, h.verse);
                          }}
                          className="list-group-item list-group-item-action text-start"
                        >
                          <div className="fw-bold small text-primary">
                            {bName} {h.chapter}:{h.verse}
                          </div>
                          <div className="vv-script-bold">
                            {highlightKeywords(h.word, bibleSearchQ, bibleHighlight)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4. SCHEDULE TAB */}
              {rightTab === "schedule" && (
                <div className="container-fluid h-100 d-flex flex-column p-0">
                  <div className="row g-2 flex-grow-1 min-h-0">
                    {/* Left: Service Cue List */}
                    <div className="col-md-5 d-flex flex-column gap-2 min-h-0">
                      <div className="d-flex flex-wrap align-items-center justify-content-between gap-1">
                        <span className="small fw-semibold text-body-secondary gc-tabular">
                          {schedule.length} {schedule.length === 1 ? "cue" : "cues"}
                        </span>
                        <div className="d-flex flex-wrap gap-1">
                          {activeSong && (
                            <button
                              type="button"
                              className="btn btn-outline-primary btn-sm py-0 px-2"
                              title={`Add "${activeSong.name}" to schedule`}
                              onClick={() => {
                                const next: ScheduleItem[] = [
                                  ...schedule,
                                  {
                                    kind: "song",
                                    id: `s-${Date.now()}`,
                                    song_id: activeSong.id,
                                    title: activeSong.name,
                                  },
                                ];
                                void saveScheduleList(next);
                                setSelScheduleIdx(next.length - 1);
                                notify(`Added "${activeSong.name}" to schedule`);
                              }}
                            >
                              + Song
                            </button>
                          )}
                          {bibles.length > 0 && (
                            <button
                              type="button"
                              className="btn btn-outline-info btn-sm py-0 px-2"
                              title="Add currently selected verse to schedule"
                              onClick={() => {
                                const bName =
                                  BIBLE_BOOKS.find((b) => b.number === selBook)?.name ||
                                  `Book ${selBook}`;
                                const label = `${bName} ${selChapter}:${selVerse}`;
                                const next: ScheduleItem[] = [
                                  ...schedule,
                                  {
                                    kind: "verse",
                                    id: `v-${Date.now()}`,
                                    book: selBook,
                                    chapter: selChapter,
                                    verse: selVerse,
                                    label,
                                  },
                                ];
                                void saveScheduleList(next);
                                setSelScheduleIdx(next.length - 1);
                                notify(`Added ${label} to schedule`);
                              }}
                            >
                              + Verse
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm py-0 px-2"
                            disabled={schedule.length === 0}
                            onClick={() => {
                              if (
                                schedule.length > 0 &&
                                window.confirm(`Clear all ${schedule.length} scheduled items?`)
                              ) {
                                void saveScheduleList([]);
                                setSelScheduleIdx(0);
                              }
                            }}
                          >
                            Clear
                          </button>
                        </div>
                      </div>

                      <div
                        id="op-schedule-list"
                        role="listbox"
                        aria-label="Service Schedule Items"
                        className="list-group flex-grow-1 overflow-auto border rounded"
                        style={{ maxHeight: "340px", minHeight: "180px" }}
                      >
                        {schedule.length === 0 ? (
                          <div className="text-body-secondary text-center small p-4">
                            Schedule is empty. Add songs or verses with <strong>+Sch</strong>,{" "}
                            <strong>+ Song</strong>, or <strong>+ Verse</strong>.
                          </div>
                        ) : (
                          schedule.map((it, i) => {
                            const selected = i === selScheduleIdx;
                            const mode = snapshot?.presentation.mode;
                            const isLiveItem = Boolean(
                              snapshot?.presentation.is_live &&
                                mode &&
                                ((it.kind === "song" &&
                                  mode.type === "lyrics" &&
                                  mode.song_id === it.song_id) ||
                                  (it.kind === "verse" &&
                                    mode.type === "verse" &&
                                    mode.book === it.book &&
                                    mode.chapter === it.chapter &&
                                    mode.verse === it.verse))
                            );
                            const label = it.kind === "verse" ? it.label : it.title;
                            return (
                              <div
                                key={it.id}
                                role="option"
                                aria-selected={selected}
                                onClick={() => setSelScheduleIdx(i)}
                                onDoubleClick={() => void runScheduleCue(it)}
                                className={`list-group-item list-group-item-action d-flex align-items-center gap-1.5 py-1.5 px-2 pointer ${
                                  selected ? "active" : ""
                                }`}
                              >
                                <span className="small opacity-75 gc-tabular" style={{ minWidth: 18 }}>
                                  {i + 1}.
                                </span>
                                <span
                                  className={`badge ${
                                    it.kind === "song"
                                      ? "text-bg-primary"
                                      : it.kind === "verse"
                                        ? "text-bg-info"
                                        : it.kind === "media"
                                          ? "text-bg-warning"
                                          : "text-bg-secondary"
                                  }`}
                                  style={{ fontSize: "0.62rem" }}
                                >
                                  {it.kind.toUpperCase()}
                                </span>
                                <span className="vv-script-bold small text-truncate flex-grow-1" title={label}>
                                  {label}
                                </span>
                                {isLiveItem && (
                                  <span className="badge text-bg-danger" style={{ fontSize: "0.6rem" }}>
                                    LIVE
                                  </span>
                                )}
                                <div
                                  className="btn-group btn-group-sm shrink-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    className={`btn py-0 px-1 ${
                                      selected ? "btn-light" : "btn-outline-success"
                                    }`}
                                    title="Present Now"
                                    aria-label={`Present ${label}`}
                                    onClick={() => {
                                      setSelScheduleIdx(i);
                                      void runScheduleCue(it);
                                    }}
                                  >
                                    <i className="bi-play-fill" />
                                  </button>
                                  <button
                                    type="button"
                                    className={`btn py-0 px-1 ${
                                      selected ? "btn-outline-light" : "btn-outline-secondary"
                                    }`}
                                    disabled={i === 0}
                                    title="Move Up"
                                    aria-label="Move Up"
                                    onClick={() => void moveSchedule(i, -1)}
                                  >
                                    &uarr;
                                  </button>
                                  <button
                                    type="button"
                                    className={`btn py-0 px-1 ${
                                      selected ? "btn-outline-light" : "btn-outline-secondary"
                                    }`}
                                    disabled={i === schedule.length - 1}
                                    title="Move Down"
                                    aria-label="Move Down"
                                    onClick={() => void moveSchedule(i, 1)}
                                  >
                                    &darr;
                                  </button>
                                  <button
                                    type="button"
                                    className={`btn py-0 px-1 ${
                                      selected ? "btn-outline-light" : "btn-outline-danger"
                                    }`}
                                    title="Remove"
                                    aria-label="Remove"
                                    onClick={() => {
                                      void saveScheduleList(schedule.filter((_, idx) => idx !== i));
                                      setSelScheduleIdx((cur) =>
                                        cur > i ? cur - 1 : Math.max(0, Math.min(cur, schedule.length - 2))
                                      );
                                    }}
                                  >
                                    &times;
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      <div className="row g-1">
                        <div className="col-4">
                          <input
                            id="op-schedule-note-title"
                            aria-label="Schedule Note Title"
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Note title"
                            value={noteTitle}
                            onChange={(e) => setNoteTitle(e.target.value)}
                          />
                        </div>
                        <div className="col-5">
                          <input
                            id="op-schedule-note-body"
                            aria-label="Schedule Note Body"
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Note body"
                            value={noteBody}
                            onChange={(e) => setNoteBody(e.target.value)}
                          />
                        </div>
                        <div className="col-3">
                          <button
                            type="button"
                            className="btn btn-outline-secondary btn-sm w-100"
                            disabled={!noteTitle.trim()}
                            onClick={() => {
                              if (!noteTitle.trim()) return;
                              const next: ScheduleItem[] = [
                                ...schedule,
                                {
                                  kind: "note",
                                  id: `n-${Date.now()}`,
                                  title: noteTitle.trim(),
                                  body: noteBody.trim(),
                                },
                              ];
                              void saveScheduleList(next);
                              setSelScheduleIdx(next.length - 1);
                              setNoteTitle("");
                              setNoteBody("");
                            }}
                          >
                            + Note
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Right: Selected Cue Preview + Actions */}
                    <div className="col-md-7 d-flex flex-column gap-2 min-h-0">
                      <div className="d-flex flex-wrap align-items-center gap-1.5">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={!schedule[selScheduleIdx]}
                          onClick={() => {
                            const it = schedule[selScheduleIdx];
                            if (it) void runScheduleCue(it);
                          }}
                        >
                          <i className="bi-play-fill me-1" />
                          PRESENT SELECTED
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={schedule[selScheduleIdx]?.kind !== "song"}
                          onClick={() => {
                            const it = schedule[selScheduleIdx];
                            if (it && it.kind === "song") void openSong(it.song_id, false);
                          }}
                        >
                          SHOW IN LYRICS TAB
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-info btn-sm ms-auto"
                          disabled={selScheduleIdx + 1 >= schedule.length}
                          onClick={() => {
                            const nextIdx = selScheduleIdx + 1;
                            const nextItem = schedule[nextIdx];
                            if (!nextItem) return;
                            setSelScheduleIdx(nextIdx);
                            void runScheduleCue(nextItem);
                          }}
                        >
                          Next Cue &rarr;
                        </button>
                      </div>

                      <div
                        className="border rounded p-3 vv-script-bold flex-grow-1 overflow-auto gc-elevated"
                        style={{ whiteSpace: "pre-wrap", minHeight: "200px", maxHeight: "360px" }}
                      >
                        {schedulePreviewText}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 5. MEDIA TAB (GraphicsTab.html) */}
              {rightTab === "media" && config && (
                <div className="container-fluid">
                  <div className="row py-2 align-items-end g-2">
                    <div className="col-6">
                      <div className="form-label fw-semibold small mb-1">ACTIVE BACKGROUND</div>
                      <img
                        src={resolveBackendUrl(`/media/backgrounds/${config.background_asset || "a.jpg"}`)}
                        alt="Active Background"
                        className="img-thumbnail w-100"
                        style={{ aspectRatio: "16/9", objectFit: "cover", maxHeight: "145px" }}
                      />
                    </div>

                    <div className="col-6">
                      <div className="form-label fw-semibold small mb-1">LOGO</div>
                      <img
                        src={resolveBackendUrl(`/media/backgrounds/${config.logo_asset || config.background_asset || "b.jpg"}`)}
                        alt="Logo"
                        className="img-thumbnail w-100"
                        style={{ aspectRatio: "16/9", objectFit: "cover", maxHeight: "145px" }}
                      />
                    </div>
                  </div>

                  {/* Playback & AUX Toolbar */}
                  <div className="row py-2 g-2 align-items-center">
                    <div className="col-auto">
                      <div className="btn-group btn-group-sm">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          title="Play AUX"
                          onClick={() => apiJson("/api/aux/control", "POST", { command: "play" })}
                        >
                          <i className="bi-play" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          title="Pause AUX"
                          onClick={() => apiJson("/api/aux/control", "POST", { command: "pause" })}
                        >
                          <i className="bi-pause" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          title="Mute/Unmute"
                          onClick={() =>
                            apiJson("/api/aux/control", "POST", { command: "toggle_mute" })
                          }
                        >
                          <i className="bi-volume-up" />
                        </button>
                      </div>
                    </div>
                    <div className="col-auto">
                      <input
                        id="op-aux-caption"
                        aria-label="AUX Display Caption"
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="AUX Caption"
                        value={auxCaption}
                        onChange={(e) => setAuxCaption(e.target.value)}
                      />
                    </div>
                    <div className="col-auto form-check mb-0 ms-1">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        id="auxContainChk"
                        checked={auxFitContain}
                        onChange={(e) => setAuxFitContain(e.target.checked)}
                      />
                      <label className="form-check-label small" htmlFor="auxContainChk">
                        Fit
                      </label>
                    </div>
                  </div>

                  {/* Visual Setup Target (Separate Bible vs Song Backgrounds & Colors) */}
                  <div className="gc-elevated p-2 mb-2 d-flex flex-wrap align-items-center justify-content-between gap-2 small">
                    <div className="d-flex flex-wrap align-items-center gap-2">
                      <span className="fw-semibold text-body-secondary">Setup Target:</span>
                      <div className="btn-group btn-group-sm" role="group" aria-label="Media Setup Target">
                        <button
                          id="op-media-target-verse"
                          type="button"
                          aria-pressed={mediaTarget === "verse"}
                          className={`btn ${mediaTarget === "verse" ? "btn-primary" : "btn-outline-secondary"}`}
                          onClick={() => setMediaTarget("verse")}
                        >
                          Bible Verses
                        </button>
                        <button
                          id="op-media-target-song"
                          type="button"
                          aria-pressed={mediaTarget === "song"}
                          className={`btn ${mediaTarget === "song" ? "btn-primary" : "btn-outline-secondary"}`}
                          onClick={() => setMediaTarget("song")}
                        >
                          Song Lyrics
                        </button>
                      </div>
                      <div className="form-check mb-0 ms-1">
                        <input
                          id="op-media-song-separate"
                          type="checkbox"
                          className="form-check-input"
                          checked={Boolean(config.song_visuals_separate)}
                          onChange={(e) =>
                            saveConfig({ ...config, song_visuals_separate: e.target.checked })
                          }
                        />
                        <label htmlFor="op-media-song-separate" className="form-check-label">
                          Separate Song Setup
                        </label>
                      </div>
                    </div>
                    <button
                      id="op-media-clear-bg"
                      type="button"
                      className="btn btn-outline-secondary btn-sm"
                      onClick={() => {
                        if (mediaTarget === "song") {
                          saveConfig({
                            ...config,
                            song_visuals_separate: true,
                            song_background_asset: null,
                            song_is_video_background: false,
                          });
                        } else {
                          saveConfig({
                            ...config,
                            background_asset: null,
                            is_video_background: false,
                          });
                        }
                      }}
                    >
                      Clear {mediaTarget === "song" ? "Song" : "Bible"} BG
                    </button>
                  </div>

                  {/* Color Controls */}
                  <div className="row py-2">
                    <div className="col-md-6 mb-2">
                      <div className="form-label fw-semibold small mb-1">
                        {mediaTarget === "song" ? "SONG TEXT COLOR" : "BIBLE TEXT COLOR"}
                      </div>
                      <div className="d-flex gap-1 align-items-center">
                        <label htmlFor="op-text1-color" className="btn btn-secondary btn-sm d-inline-flex align-items-center gap-1 mb-0">
                          <input
                            id="op-text1-color"
                            aria-label="Primary Text Color"
                            type="color"
                            value={
                              mediaTarget === "song"
                                ? config.song_text1_color || config.text1_color
                                : config.text1_color
                            }
                            onChange={(e) =>
                              saveConfig(
                                mediaTarget === "song"
                                  ? { ...config, song_visuals_separate: true, song_text1_color: e.target.value }
                                  : { ...config, text1_color: e.target.value }
                              )
                            }
                            style={{ width: 16, height: 16, padding: 0, border: 0 }}
                          />
                          TEXT 1
                        </label>
                        <label htmlFor="op-text2-color" className="btn btn-secondary btn-sm d-inline-flex align-items-center gap-1 mb-0">
                          <input
                            id="op-text2-color"
                            aria-label="Secondary Text Color"
                            type="color"
                            value={
                              mediaTarget === "song"
                                ? config.song_text2_color || config.text2_color
                                : config.text2_color
                            }
                            onChange={(e) =>
                              saveConfig(
                                mediaTarget === "song"
                                  ? { ...config, song_visuals_separate: true, song_text2_color: e.target.value }
                                  : { ...config, text2_color: e.target.value }
                              )
                            }
                            style={{ width: 16, height: 16, padding: 0, border: 0 }}
                          />
                          TEXT 2
                        </label>
                      </div>
                    </div>
                    <div className="col-md-6 mb-2">
                      <div className="form-label fw-semibold small mb-1">
                        {mediaTarget === "song" ? "SONG OVERLAY COLOR" : "OVERLAY COLOR"}
                      </div>
                      <div className="d-flex gap-2 align-items-center">
                        <label htmlFor="op-layer-color" className="btn btn-secondary btn-sm d-inline-flex align-items-center gap-1 mb-0">
                          <input
                            id="op-layer-color"
                            aria-label="Background Overlay Color"
                            type="color"
                            value={
                              mediaTarget === "song"
                                ? config.song_layer_color || config.layer_color
                                : config.layer_color
                            }
                            onChange={(e) =>
                              saveConfig(
                                mediaTarget === "song"
                                  ? { ...config, song_visuals_separate: true, song_layer_color: e.target.value }
                                  : { ...config, layer_color: e.target.value }
                              )
                            }
                            style={{ width: 16, height: 16, padding: 0, border: 0 }}
                          />
                          OVERLAY
                        </label>
                        <div className="form-check mb-0">
                          <input
                            type="checkbox"
                            className="form-check-input"
                            id="shadedChk"
                            checked={
                              mediaTarget === "song"
                                ? Boolean(config.song_shaded_background)
                                : config.shaded_background
                            }
                            onChange={(e) =>
                              saveConfig(
                                mediaTarget === "song"
                                  ? { ...config, song_visuals_separate: true, song_shaded_background: e.target.checked }
                                  : { ...config, shaded_background: e.target.checked }
                              )
                            }
                          />
                          <label className="form-check-label small" htmlFor="shadedChk">
                            Shaded
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Thumbnail Cards Grid (.bkgnd-card) */}
                  <div className="row g-2 pt-1">
                    {backgrounds.map((bg) => {
                      const url = resolveBackendUrl(`/media/backgrounds/${encodeURIComponent(bg)}`);
                      const kind = inferMediaKind(bg);
                      const isSel =
                        mediaTarget === "song"
                          ? config.song_background_asset === bg
                          : config.background_asset === bg;
                      return (
                        <div className="col-6 col-sm-4 col-md-3" key={bg}>
                          <div className={`card bkgnd-card ${isSel ? "selected-card" : ""}`}>
                            {kind === "video" ? (
                              <div className="graphicsthumbnail bg-black d-flex align-items-center justify-content-center text-light small px-1">
                                {bg}
                              </div>
                            ) : (
                              <img
                                src={url}
                                alt={bg}
                                className="graphicsthumbnail"
                                onClick={() =>
                                  saveConfig(
                                    mediaTarget === "song"
                                      ? {
                                          ...config,
                                          song_visuals_separate: true,
                                          song_background_asset: bg,
                                          song_is_video_background: false,
                                        }
                                      : {
                                          ...config,
                                          background_asset: bg,
                                          is_video_background: false,
                                        }
                                  )
                                }
                              />
                            )}
                            <div className="card-icon-overlay">
                              <button
                                type="button"
                                className="card-icon-btn"
                                title={
                                  mediaTarget === "song"
                                    ? "Set Song Background"
                                    : "Set Bible Background"
                                }
                                onClick={() =>
                                  saveConfig(
                                    mediaTarget === "song"
                                      ? {
                                          ...config,
                                          song_visuals_separate: true,
                                          song_background_asset: bg,
                                          song_is_video_background: kind === "video",
                                        }
                                      : {
                                          ...config,
                                          background_asset: bg,
                                          is_video_background: kind === "video",
                                        }
                                  )
                                }
                              >
                                <i className="bi-image" />
                              </button>
                              <button
                                type="button"
                                className="card-icon-btn"
                                title="Set Logo"
                                onClick={() => saveConfig({ ...config, logo_asset: bg })}
                              >
                                <i className="bi-star" />
                              </button>
                              <button
                                type="button"
                                className="card-icon-btn"
                                title="Present on Main Display"
                                onClick={() =>
                                  apiJson("/api/present/media", "POST", {
                                    kind,
                                    asset_url: url,
                                    fit_contain: auxFitContain,
                                  })
                                }
                              >
                                <i className="bi-tv" />
                              </button>
                              <button
                                type="button"
                                className="card-icon-btn"
                                title="Send to AUX Display"
                                onClick={() =>
                                  apiJson("/api/aux", "POST", {
                                    asset_url: url,
                                    kind,
                                    fit_contain: auxFitContain,
                                    caption: auxCaption || null,
                                  })
                                }
                              >
                                <i className="bi-display" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 6. SCREENS TAB (ScreensTab.html + OBS + Remote) */}
              {rightTab === "screens" && config && (
                <div className="container-fluid">
                  <div className="d-flex justify-content-between align-items-center py-1">
                    <p className="h6 mb-0">Screen Setup</p>
                    <span className="badge text-bg-secondary">
                      {nativeUi
                        ? `Native Desktop (${monitors.length || 1} display${monitors.length === 1 ? "" : "s"})`
                        : "Browser Mode"}
                    </span>
                  </div>
                  <div className="row py-2 g-2 mb-2">
                    <div className="col-6 col-xl-3">
                      <button
                        type="button"
                        onClick={() => openDisplayWindow("projector")}
                        className="btn btn-outline-primary btn-sm w-100"
                      >
                        Main Presentation
                      </button>
                    </div>
                    <div className="col-6 col-xl-3">
                      <button
                        type="button"
                        onClick={() => openDisplayWindow("stageview")}
                        className="btn btn-outline-primary btn-sm w-100"
                      >
                        Stageview
                      </button>
                    </div>
                    <div className="col-6 col-xl-3">
                      <button
                        type="button"
                        onClick={() => openDisplayWindow("aux")}
                        className="btn btn-outline-primary btn-sm w-100"
                      >
                        AUX Presentation
                      </button>
                    </div>
                    <div className="col-6 col-xl-3 d-flex gap-1">
                      <button
                        id="op-screens-obs-studio"
                        type="button"
                        aria-label="Open OBS Overlay Studio"
                        onClick={() => setShowObsStudio(true)}
                        className="btn btn-info btn-sm flex-grow-1"
                      >
                        OBS Studio
                      </button>
                      <button
                        id="op-screens-obs-preview"
                        type="button"
                        aria-label="Open OBS Overlay Preview Window"
                        onClick={() => openDisplayWindow("obs")}
                        className="btn btn-outline-info btn-sm"
                        title="Open Live /obs Window"
                      >
                        <i className="bi-box-arrow-up-right" />
                      </button>
                    </div>
                  </div>

                  {/* ALL PRESENTERS MASTER ENABLE / DISABLE MATRIX */}
                  <div id="op-presenters-matrix" className="gc-elevated p-2.5 mb-2 small">
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <span className="fw-semibold">Presenter Outputs (Enable / Disable)</span>
                      <span className="text-body-secondary" style={{ fontSize: "0.72rem" }}>
                        Main Projector deactivated on Songs by default
                      </span>
                    </div>
                    <div className="table-responsive">
                      <table className="table table-sm align-middle mb-0">
                        <thead>
                          <tr>
                            <th scope="col">Presenter</th>
                            <th scope="col" className="text-center">Active</th>
                            <th scope="col" className="text-center">Bible Verses</th>
                            <th scope="col" className="text-center">Song Lyrics</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="fw-semibold">Main Presentation (/projector)</td>
                            <td className="text-center">
                              <input
                                id="op-pres-main-enable"
                                aria-label="Enable Main Presentation Screen"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.screens?.main_screen_enable ?? true}
                                onChange={(e) =>
                                  updateScreens({ main_screen_enable: e.target.checked })
                                }
                              />
                            </td>
                            <td className="text-center">
                              <input
                                id="op-pres-main-verse"
                                aria-label="Show Bible Verses on Main Presentation Screen"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.screens?.main_verse_enable ?? true}
                                onChange={(e) =>
                                  updateScreens({ main_verse_enable: e.target.checked })
                                }
                              />
                            </td>
                            <td className="text-center">
                              <input
                                id="op-pres-main-song"
                                aria-label="Show Song Lyrics on Main Presentation Screen"
                                className="form-check-input"
                                type="checkbox"
                                checked={Boolean(config.screens?.main_song_enable)}
                                onChange={(e) =>
                                  updateScreens({ main_song_enable: e.target.checked })
                                }
                              />
                            </td>
                          </tr>
                          <tr>
                            <td className="fw-semibold">Stageview Monitor (/stageview)</td>
                            <td className="text-center">
                              <input
                                id="op-pres-stage-enable"
                                aria-label="Enable Stageview Monitor Output"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.screens?.stage_output_enable ?? true}
                                onChange={(e) =>
                                  updateScreens({ stage_output_enable: e.target.checked })
                                }
                              />
                            </td>
                            <td className="text-center">
                              <input
                                id="op-pres-stage-verse"
                                aria-label="Show Bible Verses on Stageview"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.screens?.stage_verse_enable ?? true}
                                onChange={(e) =>
                                  updateScreens({ stage_verse_enable: e.target.checked })
                                }
                              />
                            </td>
                            <td className="text-center">
                              <input
                                id="op-pres-stage-song"
                                aria-label="Show Song Lyrics on Stageview"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.screens?.stage_song_enable ?? true}
                                onChange={(e) =>
                                  updateScreens({ stage_song_enable: e.target.checked })
                                }
                              />
                            </td>
                          </tr>
                          <tr>
                            <td className="fw-semibold">OBS Overlay (/obs)</td>
                            <td className="text-center">
                              <input
                                id="op-pres-obs-enable"
                                aria-label="Enable OBS Overlay Output"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.obs.enabled !== false}
                                onChange={(e) =>
                                  saveObs({ ...config.obs, enabled: e.target.checked })
                                }
                              />
                            </td>
                            <td className="text-center">
                              <input
                                id="op-pres-obs-verse"
                                aria-label="Show Bible Verses on OBS Overlay"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.obs.verse_enable !== false}
                                onChange={(e) =>
                                  saveObs({ ...config.obs, verse_enable: e.target.checked })
                                }
                              />
                            </td>
                            <td className="text-center">
                              <input
                                id="op-pres-obs-song"
                                aria-label="Show Song Lyrics on OBS Overlay"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.obs.song_enable !== false}
                                onChange={(e) =>
                                  saveObs({ ...config.obs, song_enable: e.target.checked })
                                }
                              />
                            </td>
                          </tr>
                          <tr>
                            <td className="fw-semibold">AUX Display (/aux)</td>
                            <td className="text-center">
                              <input
                                id="op-pres-aux-enable"
                                aria-label="Enable AUX Presentation Output"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.screens?.aux_screen_enable ?? true}
                                onChange={(e) =>
                                  updateScreens({ aux_screen_enable: e.target.checked })
                                }
                              />
                            </td>
                            <td className="text-center text-body-secondary">&mdash;</td>
                            <td className="text-center text-body-secondary">&mdash;</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="accordion">
                    {/* Main Presentation */}
                    <div className="accordion-item">
                      <h2 className="accordion-header">
                        <button
                          type="button"
                          className={`accordion-button py-2 ${openAccordion === "main" ? "" : "collapsed"}`}
                          onClick={() => setOpenAccordion("main")}
                        >
                          Main Presentation Screen Setup
                        </button>
                      </h2>
                      {openAccordion === "main" && (
                        <div className="accordion-body">
                          <div className="row g-2 mb-3">
                            <div className="col-md-4">
                              <label htmlFor="op-verse-theme-select" className="form-label small">Bible Verse Theme</label>
                              <div className="input-group input-group-sm">
                                <select
                                  id="op-verse-theme-select"
                                  className="form-select form-select-sm"
                                  value={config.active_verse_theme}
                                  onChange={(e) =>
                                    saveConfig({
                                      ...config,
                                      active_verse_theme: Number(e.target.value),
                                    })
                                  }
                                >
                                  {themes.map((t, i) => (
                                    <option key={i} value={i}>
                                      {t.theme_name}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  aria-label="Edit Bible Verse Theme"
                                  className="btn btn-outline-secondary"
                                  onClick={() =>
                                    setThemeBuilderCtx({
                                      open: true,
                                      themeIndex: config.active_verse_theme,
                                      sampleKind: "dual_verse",
                                    })
                                  }
                                >
                                  Edit
                                </button>
                              </div>
                            </div>
                            <div className="col-md-5">
                              <label htmlFor="op-lyrics-theme-select" className="form-label small">Song Lyric Theme</label>
                              <div className="input-group input-group-sm">
                                <select
                                  id="op-lyrics-theme-select"
                                  className="form-select form-select-sm"
                                  value={config.active_lyrics_theme}
                                  onChange={(e) =>
                                    saveConfig({
                                      ...config,
                                      active_lyrics_theme: Number(e.target.value),
                                    })
                                  }
                                >
                                  {themes.map((t, i) => (
                                    <option key={i} value={i}>
                                      {t.theme_name}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  id="op-open-song-theme-builder"
                                  type="button"
                                  aria-label="Edit Song Lyric Theme"
                                  className="btn btn-outline-primary"
                                  onClick={() =>
                                    setThemeBuilderCtx({
                                      open: true,
                                      themeIndex: config.active_lyrics_theme,
                                      sampleKind: "song",
                                    })
                                  }
                                >
                                  Edit Song
                                </button>
                              </div>
                            </div>
                            <div className="col-md-3 d-flex align-items-end">
                              <div className="form-check pb-1 mb-0">
                                <input
                                  id="op-screens-song-visuals-separate"
                                  type="checkbox"
                                  className="form-check-input"
                                  checked={Boolean(config.song_visuals_separate)}
                                  onChange={(e) =>
                                    saveConfig({
                                      ...config,
                                      song_visuals_separate: e.target.checked,
                                    })
                                  }
                                />
                                <label htmlFor="op-screens-song-visuals-separate" className="form-check-label small">
                                  Separate Song BG
                                </label>
                              </div>
                            </div>
                          </div>

                          <div className="mb-3">
                            <span className="fw-semibold small me-3">Justification:</span>
                            {(["left", "center", "right"] as Justification[]).map((j) => (
                              <div className="form-check form-check-inline" key={j}>
                                <input
                                  id={`op-just-${j}`}
                                  name="op-justification"
                                  className="form-check-input"
                                  type="radio"
                                  checked={(activeVerseThemeObj?.justification ?? "center") === j}
                                  onChange={() => updateActiveJustification(j)}
                                />
                                <label htmlFor={`op-just-${j}`} className="form-check-label text-capitalize small">{j}</label>
                              </div>
                            ))}
                          </div>

                          <div className="row g-2 small">
                            <div className="col-md-4 form-check">
                              <input
                                id="op-enable-transition"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.enable_transition}
                                onChange={(e) =>
                                  saveConfig({ ...config, enable_transition: e.target.checked })
                                }
                              />
                              <label htmlFor="op-enable-transition" className="form-check-label">Enable Transition</label>
                            </div>
                            <div className="col-md-4 form-check">
                              <input
                                id="op-hide-stanza"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.hide_stanza_number}
                                onChange={(e) =>
                                  saveConfig({ ...config, hide_stanza_number: e.target.checked })
                                }
                              />
                              <label htmlFor="op-hide-stanza" className="form-check-label">Hide Stanza Number</label>
                            </div>
                            <div className="col-md-4 form-check">
                              <input
                                id="op-lyrics-two-lines"
                                className="form-check-input"
                                type="checkbox"
                                checked={
                                  (config.lyrics_lines_per_slide ?? 0) === 2 ||
                                  config.show_lyrics_two_lines
                                }
                                onChange={(e) =>
                                  saveConfig({
                                    ...config,
                                    show_lyrics_two_lines: e.target.checked,
                                    lyrics_lines_per_slide: e.target.checked ? 2 : 0,
                                  })
                                }
                              />
                              <label htmlFor="op-lyrics-two-lines" className="form-check-label">Show Lyrics in Two Lines</label>
                            </div>
                            <div className="col-md-4 form-check">
                              <input
                                id="op-show-date"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.show_date}
                                onChange={(e) =>
                                  saveConfig({ ...config, show_date: e.target.checked })
                                }
                              />
                              <label htmlFor="op-show-date" className="form-check-label">Show Date and Time</label>
                            </div>
                            <div className="col-md-4 form-check">
                              <input
                                id="op-show-gc-logo"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.show_vv_logo}
                                onChange={(e) =>
                                  saveConfig({ ...config, show_vv_logo: e.target.checked })
                                }
                              />
                              <label htmlFor="op-show-gc-logo" className="form-check-label">Show GloryCast Logo</label>
                            </div>
                            <div className="col-md-4 form-check">
                              <input
                                id="op-show-custom-logo"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.show_custom_logo}
                                onChange={(e) =>
                                  saveConfig({ ...config, show_custom_logo: e.target.checked })
                                }
                              />
                              <label htmlFor="op-show-custom-logo" className="form-check-label">Show Custom Logo</label>
                            </div>
                          </div>

                          <div className="row g-2 mt-2 pt-2 border-top small">
                            <div className="col-md-5">
                              <label htmlFor="op-main-monitor" className="form-label mb-1">Presentation Monitor</label>
                              <select
                                id="op-main-monitor"
                                className="form-select form-select-sm"
                                value={
                                  config.screens?.main_monitor_index === null ||
                                  config.screens?.main_monitor_index === undefined
                                    ? "auto"
                                    : String(config.screens.main_monitor_index)
                                }
                                onChange={(e) =>
                                  updateScreens({
                                    main_monitor_index:
                                      e.target.value === "auto" ? null : Number(e.target.value),
                                  })
                                }
                              >
                                <option value="auto">
                                  Auto ({monitors.length > 1 ? `Monitor 2: ${monitors[1]?.name}` : monitors[0]?.name ?? "Primary"})
                                </option>
                                {monitors.map((m) => (
                                  <option key={m.index} value={String(m.index)}>
                                    Monitor {m.index + 1}: {m.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="col-md-3">
                              <label htmlFor="op-main-window-mode" className="form-label mb-1">Window Mode</label>
                              <select
                                id="op-main-window-mode"
                                className="form-select form-select-sm"
                                value={
                                  config.screens?.main_fullscreen === null ||
                                  config.screens?.main_fullscreen === undefined
                                    ? "auto"
                                    : config.screens.main_fullscreen
                                      ? "fullscreen"
                                      : "windowed"
                                }
                                onChange={(e) =>
                                  updateScreens({
                                    main_fullscreen:
                                      e.target.value === "auto"
                                        ? null
                                        : e.target.value === "fullscreen",
                                  })
                                }
                              >
                                <option value="auto">Auto (Fullscreen on 2+ displays)</option>
                                <option value="fullscreen">Fullscreen (Kiosk)</option>
                                <option value="windowed">Windowed (960x540)</option>
                              </select>
                            </div>
                            <div className="col-md-4 d-flex flex-column justify-content-end gap-1">
                              <div className="form-check">
                                <input
                                  id="op-auto-open-present"
                                  className="form-check-input"
                                  type="checkbox"
                                  checked={config.screens?.auto_open_on_present ?? true}
                                  onChange={(e) =>
                                    updateScreens({ auto_open_on_present: e.target.checked })
                                  }
                                />
                                <label htmlFor="op-auto-open-present" className="form-check-label">Auto-open Window on Present</label>
                              </div>
                              <div className="form-check">
                                <input
                                  id="op-main-screen-enable"
                                  className="form-check-input"
                                  type="checkbox"
                                  checked={config.screens?.main_screen_enable ?? true}
                                  onChange={(e) =>
                                    updateScreens({ main_screen_enable: e.target.checked })
                                  }
                                />
                                <label htmlFor="op-main-screen-enable" className="form-check-label">Enable Presentation Screen</label>
                              </div>
                              <div className="form-check">
                                <input
                                  id="op-main-song-enable"
                                  className="form-check-input"
                                  type="checkbox"
                                  checked={Boolean(config.screens?.main_song_enable)}
                                  onChange={(e) =>
                                    updateScreens({ main_song_enable: e.target.checked })
                                  }
                                />
                                <label htmlFor="op-main-song-enable" className="form-check-label">Show Songs on Main Screen</label>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Stageview */}
                    <div className="accordion-item">
                      <h2 className="accordion-header">
                        <button
                          type="button"
                          className={`accordion-button py-2 ${openAccordion === "stage" ? "" : "collapsed"}`}
                          onClick={() => setOpenAccordion("stage")}
                        >
                          Stageview Screen Setup
                        </button>
                      </h2>
                      {openAccordion === "stage" && (
                        <div className="accordion-body">
                          <div className="row g-2 mb-2 small">
                            <div className="col-md-5">
                              <label htmlFor="op-stage-monitor" className="form-label mb-1">Stageview Monitor</label>
                              <select
                                id="op-stage-monitor"
                                className="form-select form-select-sm"
                                value={
                                  config.screens?.stage_monitor_index === null ||
                                  config.screens?.stage_monitor_index === undefined
                                    ? "auto"
                                    : String(config.screens.stage_monitor_index)
                                }
                                onChange={(e) =>
                                  updateScreens({
                                    stage_monitor_index:
                                      e.target.value === "auto" ? null : Number(e.target.value),
                                  })
                                }
                              >
                                <option value="auto">Auto (Primary Display)</option>
                                {monitors.map((m) => (
                                  <option key={m.index} value={String(m.index)}>
                                    Monitor {m.index + 1}: {m.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="col-md-7 d-flex align-items-end gap-3 pb-1">
                              <div className="form-check">
                                <input
                                  id="op-stage-auto-open"
                                  className="form-check-input"
                                  type="checkbox"
                                  checked={config.screens?.stage_screen_enable ?? false}
                                  onChange={(e) =>
                                    updateScreens({ stage_screen_enable: e.target.checked })
                                  }
                                />
                                <label htmlFor="op-stage-auto-open" className="form-check-label">Auto-open Stageview</label>
                              </div>
                              <div className="form-check">
                                <input
                                  id="op-stage-fullscreen"
                                  className="form-check-input"
                                  type="checkbox"
                                  checked={config.screens?.stage_fullscreen ?? false}
                                  onChange={(e) =>
                                    updateScreens({ stage_fullscreen: e.target.checked })
                                  }
                                />
                                <label htmlFor="op-stage-fullscreen" className="form-check-label">Stageview Fullscreen</label>
                              </div>
                            </div>
                          </div>
                          <label htmlFor="op-stage-alert-msg" className="form-label small">Stage Message Alert</label>
                          <textarea
                            id="op-stage-alert-msg"
                            className="form-control form-control-sm mb-2"
                            rows={2}
                            value={alertDraft}
                            onChange={(e) => setAlertDraft(e.target.value)}
                          />
                          <div className="d-flex gap-2 mb-3">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() =>
                                sendCommand({ action: "update_stage", alert_message: alertDraft })
                              }
                            >
                              SHOW MESSAGE
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setAlertDraft("");
                                sendCommand({ action: "update_stage", alert_message: "" });
                              }}
                            >
                              CLEAR MESSAGE
                            </button>
                          </div>

                          <Suspense fallback={null}>
                            <StageMonitorCustomizer
                              config={config}
                              snapshot={snapshot}
                              themes={themes}
                              fontsList={fontsList}
                              onUpdateStageMonitor={updateStageMonitor}
                            />
                          </Suspense>
                        </div>
                      )}
                    </div>

                    {/* OBS Overlay */}
                    <div className="accordion-item">
                      <h2 className="accordion-header">
                        <button
                          type="button"
                          className={`accordion-button py-2 ${openAccordion === "obs" ? "" : "collapsed"}`}
                          onClick={() => setOpenAccordion("obs")}
                        >
                          OBS Live Stream Overlay &amp; Scene Switching
                        </button>
                      </h2>
                      {openAccordion === "obs" && (
                        <div className="accordion-body small">
                          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                            <button
                              id="op-open-obs-studio"
                              type="button"
                              aria-label="Open OBS Studio Builder and Presets"
                              className="btn btn-primary btn-sm"
                              onClick={() => setShowObsStudio(true)}
                            >
                              <i className="bi-broadcast-pin me-1" />
                              OBS Studio Builder &amp; Presets
                            </button>
                            <button
                              id="op-obs-open-win"
                              type="button"
                              aria-label="Open Live OBS Overlay Window"
                              className="btn btn-outline-info btn-sm"
                              onClick={() => openDisplayWindow("obs")}
                            >
                              Open /obs Window
                            </button>
                          </div>

                          {remoteInfo && (
                            <div className="d-flex flex-column gap-2 mb-3">
                              <div className="input-group input-group-sm">
                                <span className="input-group-text">OBS URL (Same PC)</span>
                                <input
                                  id="op-obs-url"
                                  aria-label="Local OBS Overlay URL"
                                  className="form-control font-monospace"
                                  value={remoteInfo.obs_local_url || `http://127.0.0.1:${remoteInfo.port}/obs`}
                                  readOnly
                                />
                                <button
                                  id="op-obs-copy-url"
                                  aria-label="Copy Same-PC OBS Overlay URL"
                                  className="btn btn-secondary"
                                  type="button"
                                  onClick={() => {
                                    const localUrl =
                                      remoteInfo.obs_local_url ||
                                      `http://127.0.0.1:${remoteInfo.port}/obs`;
                                    navigator.clipboard?.writeText(localUrl);
                                    notify("Copied local OBS URL (127.0.0.1)");
                                  }}
                                >
                                  COPY
                                </button>
                                <button
                                  id="op-obs-test-signal"
                                  aria-label="Toggle OBS Test Overlay"
                                  className={`btn ${config.obs.test_overlay ? "btn-warning" : "btn-outline-info"}`}
                                  type="button"
                                  onClick={() =>
                                    saveObs({ ...config.obs, test_overlay: !config.obs.test_overlay })
                                  }
                                >
                                  {config.obs.test_overlay ? "STOP TEST" : "TEST OBS"}
                                </button>
                              </div>
                              <div className="row g-2">
                                <div className="col-md-6">
                                  <div className="input-group input-group-sm">
                                    <span className="input-group-text">Verse Only URL</span>
                                    <input
                                      id="op-obs-verse-url"
                                      aria-label="OBS Bible Verse Only URL"
                                      className="form-control font-monospace"
                                      value={
                                        remoteInfo.obs_verse_url ||
                                        `http://127.0.0.1:${remoteInfo.port}/obs?only=verse`
                                      }
                                      readOnly
                                    />
                                    <button
                                      id="op-obs-copy-verse-url"
                                      aria-label="Copy Verse Only OBS URL"
                                      className="btn btn-outline-secondary"
                                      type="button"
                                      onClick={() => {
                                        const u =
                                          remoteInfo.obs_verse_url ||
                                          `http://127.0.0.1:${remoteInfo.port}/obs?only=verse`;
                                        navigator.clipboard?.writeText(u);
                                        notify("Copied Verse-only OBS URL");
                                      }}
                                    >
                                      COPY
                                    </button>
                                  </div>
                                </div>
                                <div className="col-md-6">
                                  <div className="input-group input-group-sm">
                                    <span className="input-group-text">Song Only URL</span>
                                    <input
                                      id="op-obs-song-url"
                                      aria-label="OBS Song Lyrics Only URL"
                                      className="form-control font-monospace"
                                      value={
                                        remoteInfo.obs_song_url ||
                                        `http://127.0.0.1:${remoteInfo.port}/obs?only=song`
                                      }
                                      readOnly
                                    />
                                    <button
                                      id="op-obs-copy-song-url"
                                      aria-label="Copy Song Only OBS URL"
                                      className="btn btn-outline-secondary"
                                      type="button"
                                      onClick={() => {
                                        const u =
                                          remoteInfo.obs_song_url ||
                                          `http://127.0.0.1:${remoteInfo.port}/obs?only=song`;
                                        navigator.clipboard?.writeText(u);
                                        notify("Copied Song-only OBS URL");
                                      }}
                                    >
                                      COPY
                                    </button>
                                  </div>
                                </div>
                              </div>
                              <div className="input-group input-group-sm">
                                <span className="input-group-text">OBS URL (2nd PC LAN)</span>
                                <input
                                  id="op-obs-lan-url"
                                  aria-label="LAN OBS Overlay URL"
                                  className="form-control font-monospace"
                                  value={remoteInfo.obs_url}
                                  readOnly
                                />
                                <button
                                  id="op-obs-copy-lan-url"
                                  aria-label="Copy LAN OBS Overlay URL"
                                  className="btn btn-outline-secondary"
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(remoteInfo.obs_url);
                                    notify("Copied LAN OBS URL");
                                  }}
                                >
                                  COPY LAN
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="gc-elevated p-2 mb-2 d-flex flex-wrap align-items-center justify-content-between gap-2">
                            <div className="d-flex align-items-center gap-2">
                              <span className="fw-semibold">Editing OBS Setup:</span>
                              <div className="btn-group btn-group-sm" role="group" aria-label="OBS Setup Target">
                                <button
                                  id="op-obs-profile-verse"
                                  type="button"
                                  aria-pressed={obsTarget === "verse"}
                                  className={`btn ${obsTarget === "verse" ? "btn-primary" : "btn-outline-secondary"}`}
                                  onClick={() => setObsTarget("verse")}
                                >
                                  Bible Verses
                                </button>
                                <button
                                  id="op-obs-profile-song"
                                  type="button"
                                  aria-pressed={obsTarget === "song"}
                                  className={`btn ${obsTarget === "song" ? "btn-primary" : "btn-outline-secondary"}`}
                                  onClick={() => setObsTarget("song")}
                                >
                                  Song Lyrics
                                </button>
                              </div>
                            </div>
                            <div className="form-check mb-0">
                              <input
                                id="op-obs-song-separate"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.obs.song_separate !== false}
                                onChange={(e) =>
                                  saveObs({ ...config.obs, song_separate: e.target.checked })
                                }
                              />
                              <label htmlFor="op-obs-song-separate" className="form-check-label">
                                Separate Song OBS Style
                              </label>
                            </div>
                          </div>

                          <div className="row g-2 mb-2">
                            <div className="col-md-4">
                              <label htmlFor="op-obs-preset-select" className="form-label mb-1">
                                {obsTarget === "song" ? "Song Overlay Preset" : "Verse Overlay Preset"}
                              </label>
                              <select
                                id="op-obs-preset-select"
                                aria-label="OBS Overlay Preset"
                                className="form-select form-select-sm"
                                value={normalizeObsStyle(
                                  obsTarget === "song"
                                    ? (config.obs.song_style ?? DEFAULT_SONG_OBS_STYLE)
                                    : config.obs.style
                                ).preset_id}
                                onChange={(e) => {
                                  const matched = findObsPreset(e.target.value, config.obs.custom_presets);
                                  if (matched) {
                                    saveObs(applyObsPresetToProfile(config.obs, matched, obsTarget));
                                  }
                                }}
                              >
                                {(config.obs.custom_presets ?? []).length > 0 && (
                                  <optgroup label="Custom Presets">
                                    {(config.obs.custom_presets ?? []).map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.name}
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                                <optgroup label="Curated Broadcast Presets">
                                  {CURATED_OBS_PRESETS.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name}
                                    </option>
                                  ))}
                                </optgroup>
                              </select>
                            </div>
                            <div className="col-md-4">
                              <label htmlFor="op-obs-bg-mode" className="form-label mb-1">Background Mode</label>
                              <select
                                id="op-obs-bg-mode"
                                className="form-select form-select-sm"
                                value={config.obs.bg_mode}
                                onChange={(e) =>
                                  saveObs({ ...config.obs, bg_mode: e.target.value as ObsBgMode })
                                }
                              >
                                <option value="transparent">Transparent Alpha</option>
                                <option value="green_screen">Chroma Green (#00b140)</option>
                              </select>
                            </div>
                            <div className="col-md-4">
                              <label htmlFor="op-obs-position" className="form-label mb-1">
                                {obsTarget === "song" ? "Song Overlay Position" : "Verse Overlay Position"}
                              </label>
                              <select
                                id="op-obs-position"
                                className="form-select form-select-sm"
                                value={
                                  obsTarget === "song"
                                    ? (config.obs.song_position ?? config.obs.position)
                                    : config.obs.position
                                }
                                onChange={(e) => {
                                  const pos = e.target.value as ObsPosition;
                                  saveObs(
                                    obsTarget === "song"
                                      ? { ...config.obs, song_separate: true, song_position: pos }
                                      : { ...config.obs, position: pos }
                                  );
                                }}
                              >
                                {OBS_POSITIONS.map((pos) => (
                                  <option key={pos} value={pos}>
                                    {OBS_POSITION_LABELS[pos]}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="col-md-6 pt-1 d-flex align-items-center">
                              <div className="form-check">
                                <input
                                  id="op-obs-show-secondary"
                                  className="form-check-input"
                                  type="checkbox"
                                  checked={
                                    obsTarget === "song"
                                      ? (config.obs.song_show_secondary ?? false)
                                      : config.obs.show_secondary
                                  }
                                  onChange={(e) =>
                                    saveObs(
                                      obsTarget === "song"
                                        ? {
                                            ...config.obs,
                                            song_separate: true,
                                            song_show_secondary: e.target.checked,
                                          }
                                        : { ...config.obs, show_secondary: e.target.checked }
                                    )
                                  }
                                />
                                <label htmlFor="op-obs-show-secondary" className="form-check-label">
                                  Show Secondary Language ({obsTarget === "song" ? "Song" : "Verse"})
                                </label>
                              </div>
                            </div>
                            {obsTarget === "song" && (
                              <div className="col-md-6">
                                <label htmlFor="op-obs-song-max-lines" className="form-label mb-1">
                                  OBS Song Line Limit
                                </label>
                                <select
                                  id="op-obs-song-max-lines"
                                  aria-label="OBS Song Line Limit"
                                  className="form-select form-select-sm"
                                  value={config.obs.song_max_lines ?? 2}
                                  onChange={(e) =>
                                    saveObs({
                                      ...config.obs,
                                      song_max_lines: Number(e.target.value),
                                    })
                                  }
                                >
                                  <option value={2}>2 Lines (Recommended)</option>
                                  <option value={1}>1 Line</option>
                                  <option value={0}>Full Stanza (Unsplit)</option>
                                </select>
                              </div>
                            )}
                          </div>

                          <div className="border-top pt-2 mt-2">
                            <div className="form-check mb-2">
                              <input
                                id="op-obs-ws-enabled"
                                className="form-check-input"
                                type="checkbox"
                                checked={config.obs.obs_ws_enabled}
                                onChange={(e) =>
                                  saveObs({ ...config.obs, obs_ws_enabled: e.target.checked })
                                }
                              />
                              <label htmlFor="op-obs-ws-enabled" className="form-check-label fw-semibold">
                                Auto-switch OBS Scenes via obs-websocket v5
                              </label>
                            </div>
                            <div className="row g-2 mb-2">
                              <div className="col-md-6">
                                <input
                                  id="op-obs-ws-url"
                                  aria-label="OBS WebSocket URL"
                                  className="form-control form-control-sm"
                                  value={config.obs.obs_ws_url}
                                  onChange={(e) =>
                                    setConfig({
                                      ...config,
                                      obs: { ...config.obs, obs_ws_url: e.target.value },
                                    })
                                  }
                                  placeholder="ws://127.0.0.1:4455"
                                />
                              </div>
                              <div className="col-md-6">
                                <input
                                  id="op-obs-ws-password"
                                  aria-label="OBS WebSocket Password"
                                  type="password"
                                  className="form-control form-control-sm"
                                  value={config.obs.obs_ws_password}
                                  onChange={(e) =>
                                    setConfig({
                                      ...config,
                                      obs: { ...config.obs, obs_ws_password: e.target.value },
                                    })
                                  }
                                  placeholder="OBS WebSocket Password"
                                />
                              </div>
                            </div>
                            <div className="row g-2">
                              <div className="col-md-4">
                                <input
                                  id="op-obs-scene-verse"
                                  aria-label="OBS Scene on Verse"
                                  className="form-control form-control-sm"
                                  value={config.obs.scene_on_verse}
                                  onChange={(e) =>
                                    setConfig({
                                      ...config,
                                      obs: { ...config.obs, scene_on_verse: e.target.value },
                                    })
                                  }
                                  placeholder="Scene on Verse"
                                />
                              </div>
                              <div className="col-md-4">
                                <input
                                  id="op-obs-scene-lyrics"
                                  aria-label="OBS Scene on Lyrics"
                                  className="form-control form-control-sm"
                                  value={config.obs.scene_on_lyrics}
                                  onChange={(e) =>
                                    setConfig({
                                      ...config,
                                      obs: { ...config.obs, scene_on_lyrics: e.target.value },
                                    })
                                  }
                                  placeholder="Scene on Lyrics"
                                />
                              </div>
                              <div className="col-md-4 d-flex gap-1">
                                <input
                                  id="op-obs-scene-blank"
                                  aria-label="OBS Scene on Blank"
                                  className="form-control form-control-sm"
                                  value={config.obs.scene_on_blank}
                                  onChange={(e) =>
                                    setConfig({
                                      ...config,
                                      obs: { ...config.obs, scene_on_blank: e.target.value },
                                    })
                                  }
                                  placeholder="Scene on Blank"
                                />
                                <button
                                  id="op-obs-ws-save"
                                  type="button"
                                  aria-label="Save OBS WebSocket Settings"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => saveObs(config.obs)}
                                >
                                  SAVE
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: DEDICATED ALWAYS-VISIBLE LIVE MONITOR VIEW */}
          {showMonitorView && (
            <div
              className="col-12 col-lg-auto d-flex flex-column h-100"
              style={{ width: "350px", maxWidth: "100%" }}
            >
              <div className="card gc-panel h-100 d-flex flex-column overflow-hidden">
                <div className="card-header gc-card-header py-1.5 px-2.5 d-flex justify-content-between align-items-center">
                  <div className="d-flex align-items-center gap-2">
                    <span
                      className={`gc-onair-pill ${
                        snapshot?.presentation.is_live
                          ? snapshot.presentation.mode.type === "blank" || snapshot.presentation.theme_only
                            ? "is-warn"
                            : "is-live"
                          : "is-standby"
                      }`}
                    >
                      <span
                        className={`gc-live-dot ${
                          snapshot?.presentation.is_live
                            ? snapshot.presentation.mode.type === "blank" || snapshot.presentation.theme_only
                              ? "is-warn"
                              : "is-live"
                            : "is-standby"
                        }`}
                      />
                      {snapshot?.presentation.is_live
                        ? snapshot.presentation.mode.type === "blank"
                          ? "BLANK"
                          : snapshot.presentation.theme_only
                            ? "THEME"
                            : "LIVE"
                        : "STANDBY"}
                    </span>
                    <span className="fw-semibold small">Monitor View</span>
                  </div>
                  <div className="d-flex align-items-center gap-1">
                    <span className="text-body-secondary small me-1 gc-tabular" style={{ fontSize: "0.72rem" }}>
                      {monitorClock}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm py-0 px-1.5"
                      title="Open Presentation Window"
                      aria-label="Open Presentation Window"
                      onClick={() => openDisplayWindow("projector")}
                    >
                      <i className="bi-display" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm py-0 px-1.5"
                      title="Open Full Confidence Monitor"
                      aria-label="Open Full Confidence Monitor"
                      onClick={() => openDisplayWindow("stageview")}
                    >
                      <i className="bi-window-stack" />
                    </button>
                    <button
                      id="op-monitor-customize-btn"
                      type="button"
                      className="btn btn-secondary btn-sm py-0 px-1.5"
                      title="Customize Monitor View / Stageview"
                      aria-label="Customize Monitor View"
                      onClick={() => {
                        setRightTab("screens");
                        setOpenAccordion("stage");
                      }}
                    >
                      <i className="bi-sliders" />
                    </button>
                  </div>
                </div>

                <div className="card-body p-2.5 d-flex flex-column gap-2 flex-grow-1 overflow-auto">
                  <div>
                    <div className="d-flex justify-content-between align-items-center mb-1" style={{ fontSize: "0.7rem" }}>
                      <span className="text-body-secondary fw-semibold">PROGRAM OUTPUT</span>
                      <span className="text-info text-truncate gc-tabular" style={{ maxWidth: 165 }}>
                        {targetMonitorLabel}
                      </span>
                    </div>
                    {snapshot?.presentation.is_live &&
                      !snapshot.presentation.theme_only &&
                      (snapshot.presentation.mode.type === "verse" ||
                        snapshot.presentation.mode.type === "lyrics") &&
                      !isMainProjectorActive(snapshot) && (
                        <div
                          id="op-main-muted-notice"
                          className="d-flex align-items-center justify-content-between gap-2 px-2 py-1 mb-1.5 rounded border border-warning/40 bg-warning/10 text-warning"
                          style={{ fontSize: "0.68rem" }}
                        >
                          <span className="fw-semibold text-truncate">
                            Main OFF · Stage &amp; OBS Live
                          </span>
                          {snapshot.presentation.mode.type === "lyrics" &&
                            (config?.screens?.main_screen_enable ?? true) && (
                              <button
                                id="op-send-song-main-btn"
                                type="button"
                                className="btn btn-outline-warning btn-sm py-0 px-1.5 flex-shrink-0"
                                style={{ fontSize: "0.64rem" }}
                                onClick={() => updateScreens({ main_song_enable: true })}
                              >
                                Show on Main
                              </button>
                            )}
                        </div>
                      )}
                    <div className="border rounded overflow-hidden bg-black shadow-sm">
                      {snapshot ? (
                        <ResponsiveSlideCanvas
                          presentation={snapshot.presentation}
                          interactivePreview
                        />
                      ) : (
                        <div style={{ aspectRatio: "16 / 9" }} />
                      )}
                    </div>
                    <div className="btn-group btn-group-sm w-100 mt-1.5">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        title="Previous Slide"
                        onClick={() => sendCommand({ action: "prev_slide" })}
                      >
                        <i className="bi-chevron-left" /> Prev
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        title="Next Slide"
                        onClick={() => sendCommand({ action: "next_slide" })}
                      >
                        Next <i className="bi-chevron-right" />
                      </button>
                      <button
                        type="button"
                        className={`btn ${
                          snapshot?.presentation.mode.type === "blank" && snapshot.presentation.is_live
                            ? "btn-warning"
                            : "btn-outline-secondary"
                        }`}
                        title="Blank"
                        onClick={() => sendCommand({ action: "blank_toggle" })}
                      >
                        Blank
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-danger"
                        title="Close Presentation"
                        aria-label="Close Presentation"
                        onClick={() => sendCommand({ action: "close_presentation" })}
                      >
                        <i className="bi-x-lg" />
                      </button>
                    </div>
                    {snapshot?.presentation.mode.type === "lyrics" && (
                      <ObsSubPagerBar
                        id="op-obs-sub-pager"
                        subCount={snapshot.presentation.mode.obs_sub_count ?? 1}
                        subIndex={snapshot.presentation.mode.obs_sub_index ?? 0}
                        linesPer={Math.max(1, config?.obs.song_max_lines ?? 2)}
                        onSelectSub={(subIdx) =>
                          sendCommand({ action: "select_song_sub_slide", sub_index: subIdx })
                        }
                        onPrevStanza={() => sendCommand({ action: "prev_stanza" })}
                        onNextStanza={() => sendCommand({ action: "next_stanza" })}
                      />
                    )}
                    {config && (
                      <div id="op-quick-presenters" className="d-flex flex-wrap gap-1 mt-1.5">
                        <button
                          id="op-qt-main"
                          type="button"
                          aria-pressed={config.screens?.main_screen_enable ?? true}
                          className={`btn btn-sm py-0 px-1.5 flex-grow-1 ${
                            (config.screens?.main_screen_enable ?? true)
                              ? "btn-outline-success"
                              : "btn-outline-secondary"
                          }`}
                          style={{ fontSize: "0.68rem" }}
                          title="Enable or Disable Main Presentation Screen (/projector)"
                          onClick={() =>
                            updateScreens({
                              main_screen_enable: !(config.screens?.main_screen_enable ?? true),
                            })
                          }
                        >
                          Main {(config.screens?.main_screen_enable ?? true) ? "ON" : "OFF"}
                        </button>
                        <button
                          id="op-qt-main-song"
                          type="button"
                          aria-pressed={Boolean(config.screens?.main_song_enable)}
                          className={`btn btn-sm py-0 px-1.5 flex-grow-1 ${
                            config.screens?.main_song_enable
                              ? "btn-outline-info"
                              : "btn-outline-secondary"
                          }`}
                          style={{ fontSize: "0.68rem" }}
                          title="Enable or Disable Song Lyrics on Main Presentation Screen (OFF by default)"
                          onClick={() =>
                            updateScreens({
                              main_song_enable: !Boolean(config.screens?.main_song_enable),
                            })
                          }
                        >
                          Song→Main {config.screens?.main_song_enable ? "ON" : "OFF"}
                        </button>
                        <button
                          id="op-qt-stage"
                          type="button"
                          aria-pressed={config.screens?.stage_output_enable ?? true}
                          className={`btn btn-sm py-0 px-1.5 flex-grow-1 ${
                            (config.screens?.stage_output_enable ?? true)
                              ? "btn-outline-success"
                              : "btn-outline-secondary"
                          }`}
                          style={{ fontSize: "0.68rem" }}
                          title="Enable or Disable Stageview Monitor (/stageview)"
                          onClick={() =>
                            updateScreens({
                              stage_output_enable: !(config.screens?.stage_output_enable ?? true),
                            })
                          }
                        >
                          Stage {(config.screens?.stage_output_enable ?? true) ? "ON" : "OFF"}
                        </button>
                        <button
                          id="op-qt-obs"
                          type="button"
                          aria-pressed={config.obs.enabled !== false}
                          className={`btn btn-sm py-0 px-1.5 flex-grow-1 ${
                            config.obs.enabled !== false
                              ? "btn-outline-success"
                              : "btn-outline-secondary"
                          }`}
                          style={{ fontSize: "0.68rem" }}
                          title="Enable or Disable OBS Overlay (/obs)"
                          onClick={() =>
                            saveObs({ ...config.obs, enabled: !(config.obs.enabled !== false) })
                          }
                        >
                          OBS {config.obs.enabled !== false ? "ON" : "OFF"}
                        </button>
                        <button
                          id="op-qt-aux"
                          type="button"
                          aria-pressed={config.screens?.aux_screen_enable ?? true}
                          className={`btn btn-sm py-0 px-1.5 flex-grow-1 ${
                            (config.screens?.aux_screen_enable ?? true)
                              ? "btn-outline-success"
                              : "btn-outline-secondary"
                          }`}
                          style={{ fontSize: "0.68rem" }}
                          title="Enable or Disable AUX Presentation Screen (/aux)"
                          onClick={() =>
                            updateScreens({
                              aux_screen_enable: !(config.screens?.aux_screen_enable ?? true),
                            })
                          }
                        >
                          AUX {(config.screens?.aux_screen_enable ?? true) ? "ON" : "OFF"}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* UP NEXT CONFIDENCE READOUT */}
                  <div className="gc-elevated p-2 flex-grow-1 d-flex flex-column" style={{ minHeight: 110 }}>
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <span className="text-success fw-bold" style={{ fontSize: "0.7rem", letterSpacing: "0.04em" }}>
                        UP NEXT (CONFIDENCE)
                      </span>
                      {statusText && (
                        <span className="text-body-secondary text-truncate vv-script-bold gc-tabular" style={{ fontSize: "0.72rem", maxWidth: 150 }}>
                          {statusText}
                        </span>
                      )}
                    </div>
                    <div className="vv-script-bold small flex-grow-1 overflow-auto" style={{ whiteSpace: "pre-wrap" }}>
                      {nextPrimaryPreview ? (
                        <>
                          <div>{nextPrimaryPreview}</div>
                          {nextSecondaryPreview && (
                            <div className="text-body-secondary mt-1 pt-1 border-top">
                              {nextSecondaryPreview}
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="text-body-secondary fw-normal">
                          Present a verse or song slide to monitor live output and up-next preview.
                        </span>
                      )}
                    </div>
                  </div>

                  {/* CHORD BADGE + QUICK STAGE ALERT */}
                  {snapshot?.stage.live_chord_title && (
                    <button
                      type="button"
                      className="btn btn-outline-info btn-sm w-100 text-start d-flex justify-content-between align-items-center"
                      onClick={() => setShowChordsModal(true)}
                    >
                      <span className="text-truncate">
                        <i className="bi-music-note-beamed me-1" />
                        {snapshot.stage.live_chord_title}
                      </span>
                      <span className="badge text-bg-info">
                        {snapshot.stage.live_chord_key || "Chords"}
                      </span>
                    </button>
                  )}

                  <div>
                    <label htmlFor="op-monitor-stage-alert" className="form-label mb-1 text-body-secondary" style={{ fontSize: "0.7rem", letterSpacing: "0.04em" }}>
                      STAGE ALERT MESSAGE
                    </label>
                    <div className="input-group input-group-sm">
                      <input
                        id="op-monitor-stage-alert"
                        className="form-control"
                        placeholder="Quick stage alert..."
                        value={alertDraft}
                        onChange={(e) => setAlertDraft(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-warning"
                        onClick={() =>
                          sendCommand({ action: "update_stage", alert_message: alertDraft })
                        }
                      >
                        Send
                      </button>
                      {snapshot?.stage.alert_message && (
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          onClick={() => {
                            setAlertDraft("");
                            sendCommand({ action: "update_stage", alert_message: "" });
                          }}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Compact Keyboard Shortcut Bar */}
                <div className="gc-shortcut-bar px-2.5 py-1.5 d-flex flex-wrap align-items-center justify-content-between gap-1">
                  <span className="d-inline-flex align-items-center gap-1">
                    <kbd className="gc-kbd">&larr;/&rarr;</kbd>
                    <span>Slide</span>
                  </span>
                  <span className="d-inline-flex align-items-center gap-1">
                    <kbd className="gc-kbd">B</kbd>
                    <span>Blank</span>
                  </span>
                  <span className="d-inline-flex align-items-center gap-1">
                    <kbd className="gc-kbd">T</kbd>
                    <span>Theme</span>
                  </span>
                  <span className="d-inline-flex align-items-center gap-1">
                    <kbd className="gc-kbd">Esc</kbd>
                    <span>Close</span>
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      )}

      {/* VOICE AI SONG & VERSE DETECTION DOCK */}
      {config && snapshot && (
        <Suspense fallback={null}>
          <OperatorVoiceDock
            voice={snapshot.voice}
            listenerRef={voiceRmsListenerRef}
            voiceConfig={config.voice}
            onSaveVoiceConfig={async (nextVoice) => {
              await saveConfig({ ...config, voice: nextVoice });
            }}
            onSendCommand={sendCommand}
            onCandidateProjected={(candidate) => {
              const isSong =
                candidate.kind === "song" ||
                candidate.match_kind === "song_title_match" ||
                candidate.match_kind === "song_lyric_match";
              if (isSong) {
                setLeftTab("songs");
                setRightTab("lyrics");
                if (candidate.song_id) {
                  openSong(candidate.song_id, false).catch(() => {});
                }
              } else {
                setLeftTab("bible");
                setRightTab("verses");
                if (candidate.book > 0) {
                  setSelBook(candidate.book);
                  setSelChapter(candidate.chapter);
                  setSelVerse(candidate.verse);
                }
              }
            }}
          />
        </Suspense>
      )}

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div className="toast-container position-fixed bottom-0 end-0 p-3" style={{ zIndex: 1090 }}>
          <div className="toast show gc-panel shadow-lg" role="alert">
            <div className="toast-header gc-card-header">
              <strong className="me-auto small">GloryCast</strong>
              <button type="button" className="btn-close" aria-label="Close" onClick={() => setToast(null)} />
            </div>
            <div className="toast-body small">{toast}</div>
          </div>
        </div>
      )}

      {/* RIGHT-CLICK VERSE CONTEXT MENU (#vvContextMenu) */}
      {ctxMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="vv-context-menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
        >
          <button
            className="vv-context-menu-item"
            onClick={() => {
              const { book, chapter, verse } = ctxMenu;
              setCtxMenu(null);
              openRelatedVerses(book, chapter, verse);
            }}
          >
            <i className="bi-link-45deg me-1" /> Find Related Verses
          </button>
          <button
            className="vv-context-menu-item"
            onClick={() => {
              const { book, chapter, verse } = ctxMenu;
              setCtxMenu(null);
              const bName = BIBLE_BOOKS.find((b) => b.number === book)?.name || `Book ${book}`;
              saveScheduleList([
                ...schedule,
                {
                  kind: "verse",
                  id: `v-${Date.now()}`,
                  book,
                  chapter,
                  verse,
                  label: `${bName} ${chapter}:${verse}`,
                },
              ]);
              notify(`${bName} ${chapter}:${verse} added to schedule`);
            }}
          >
            <i className="bi-bookmark-plus me-1" /> Add to Schedule
          </button>
          <button
            className="vv-context-menu-item"
            onClick={() => {
              const { book, chapter, verse, primaryText, secondaryText } = ctxMenu;
              setCtxMenu(null);
              const bName = BIBLE_BOOKS.find((b) => b.number === book)?.name || `Book ${book}`;
              const text = secondaryText
                ? `${bName} ${chapter}:${verse}\n${primaryText}\n${secondaryText}`
                : `${bName} ${chapter}:${verse}\n${primaryText}`;
              navigator.clipboard?.writeText(text);
              notify(`${bName} ${chapter}:${verse} copied to clipboard`);
            }}
          >
            <i className="bi-clipboard me-1" /> Copy to Clipboard
          </button>
        </div>
      )}

      {/* REMOTE SETUP MODAL (#p1 RemoteVVPanel.html) */}
      {showRemoteModal && remoteInfo && config && (
        <div className="modal d-block show" tabIndex={-1} style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
          <div className="modal-dialog modal-lg">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">Remote GloryCast Setup</h5>
                <button type="button" className="btn-close" aria-label="Close" onClick={() => setShowRemoteModal(false)} />
              </div>
              <div className="modal-body">
                <div className="container-fluid">
                  <div className="row py-2">
                    <div className="col-md-5 space-y-2">
                      <label htmlFor="op-remote-lan-port" className="form-label mb-1">LAN IP &amp; Port</label>
                      <input
                        id="op-remote-lan-port"
                        className="form-control form-control-sm mb-2 gc-tabular"
                        value={`${remoteInfo.lan_ip}:${remoteInfo.port}`}
                        disabled
                      />
                      <div className="form-check mb-2">
                        <input
                          className="form-check-input"
                          type="checkbox"
                          id="remPinChk"
                          checked={config.remote.require_pin}
                          onChange={(e) =>
                            saveConfig({
                              ...config,
                              remote: { ...config.remote, require_pin: e.target.checked },
                            })
                          }
                        />
                        <label className="form-check-label small" htmlFor="remPinChk">
                          Require Pairing PIN on Phone Remote
                        </label>
                      </div>
                      <div className="input-group input-group-sm">
                        <span className="input-group-text">PIN</span>
                        <input
                          id="op-remote-pin"
                          aria-label="Remote Pairing PIN"
                          className="form-control font-monospace gc-tabular"
                          value={config.remote.pin}
                          onChange={(e) =>
                            setConfig({
                              ...config,
                              remote: { ...config.remote, pin: e.target.value },
                            })
                          }
                        />
                        <button
                          className="btn btn-primary"
                          type="button"
                          onClick={() => saveConfig(config)}
                        >
                          SAVE
                        </button>
                      </div>
                    </div>

                    <div className="col-md-2" />

                    <div className="col-md-5">
                      <div className="mb-2 text-success small fw-semibold gc-tabular">
                        Remote Server Active on Port {remoteInfo.port}
                      </div>
                      <label htmlFor="op-remote-target-link" className="form-label mb-1">Remote Link</label>
                      <select
                        id="op-remote-target-link"
                        className="form-select form-select-sm mb-2"
                        value={remotePreviewTarget}
                        onChange={(e) =>
                          setRemotePreviewTarget(
                            e.target.value as
                              | "remote"
                              | "broadcast"
                              | "operator"
                              | "overlay"
                              | "obs"
                              | "stageview"
                          )
                        }
                      >
                        <option value="remote">Phone Remote Control (/remote)</option>
                        <option value="broadcast">Broadcast Overlays LAN Studio</option>
                        <option value="operator">Full Studio Console (/operator)</option>
                        <option value="overlay">Berachah Master Overlay (/overlay)</option>
                        <option value="obs">OBS Lower Third (/obs)</option>
                        <option value="stageview">Stageview (/stageview)</option>
                      </select>
                      <div className="bg-white p-2 rounded d-inline-block">
                        <img
                          src={`data:image/svg+xml;utf8,${encodeURIComponent(remoteInfo.qr_svg)}`}
                          alt="Remote QR"
                          style={{ width: 150, height: 150 }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="row py-2">
                    <div className="col-10">
                      <input
                        id="op-remote-target-url"
                        aria-label="Selected Remote Target URL"
                        className="form-control form-control-sm"
                        value={remoteTargetUrl}
                        disabled
                      />
                    </div>
                    <div className="col-2">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm w-100"
                        onClick={() => {
                          navigator.clipboard?.writeText(remoteTargetUrl);
                          notify("Link copied");
                        }}
                      >
                        COPY
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      remotePreviewTarget === "remote" ||
                      remotePreviewTarget === "obs" ||
                      remotePreviewTarget === "stageview"
                    ) {
                      openDisplayWindow(remotePreviewTarget);
                    } else if (remoteTargetUrl) {
                      window.open(remoteTargetUrl, "_blank", "noopener,noreferrer");
                    }
                  }}
                  className="btn btn-primary btn-sm"
                >
                  OPEN
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowRemoteModal(false)}
                >
                  CLOSE
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showObsStudio && config && (
        <Suspense fallback={null}>
          <ObsStudioModal
            obs={config.obs}
            presentation={snapshot?.presentation ?? null}
            fonts={fontsList}
            obsUrl={
              backendUrl
                ? remoteInfo?.obs_url || `${backendUrl}/obs`
                : remoteInfo?.obs_local_url ||
                  (remoteInfo ? `http://127.0.0.1:${remoteInfo.port}/obs` : `${window.location.origin}/obs`)
            }
            lanObsUrl={remoteInfo?.obs_url}
            sampleSong={
              activeSong
                ? (() => {
                    const previewSlide =
                      activeSlides.find((s) => !s.is_title_slide) ?? activeSlides[0];
                    return {
                      title: activeSong.name,
                      primary: previewSlide?.primary || decodeVvMarkupToText(activeSong.lyrics),
                      secondary: previewSlide?.secondary ?? null,
                      primary_font: activeSong.font,
                      secondary_font: activeSong.font2 || null,
                      copyright: activeSong.copy || undefined,
                      stanza_label: previewSlide?.stanza_label ?? null,
                    };
                  })()
                : null
            }
            onSaveObs={saveObs}
            onOpenObsWindow={() => openDisplayWindow("obs")}
            onOpenBroadcastStudio={() => {
              setShowObsStudio(false);
              setWorkspaceMode("broadcast");
            }}
            onClose={() => setShowObsStudio(false)}
          />
        </Suspense>
      )}

      {themeBuilderCtx.open && (
        <Suspense fallback={null}>
          <ThemeBuilderModal
            themes={themes}
            fonts={fontsList}
            backgrounds={backgrounds}
            backgroundUrl={
              themeBuilderCtx.sampleKind === "song" && config?.song_visuals_separate
                ? config.song_background_asset
                  ? resolveBackendUrl(`/media/backgrounds/${config.song_background_asset}`)
                  : undefined
                : config?.background_asset
                  ? resolveBackendUrl(`/media/backgrounds/${config.background_asset}`)
                  : undefined
            }
            initialThemeIndex={themeBuilderCtx.themeIndex}
            initialSampleKind={themeBuilderCtx.sampleKind}
            sampleSong={
              activeSong
                ? (() => {
                    const previewSlide =
                      activeSlides.find((s) => !s.is_title_slide) ?? activeSlides[0];
                    return {
                      title: activeSong.name,
                      primary: previewSlide?.primary || decodeVvMarkupToText(activeSong.lyrics),
                      secondary: previewSlide?.secondary ?? null,
                      primary_font: activeSong.font,
                      secondary_font: activeSong.font2 || null,
                    };
                  })()
                : null
            }
            onSaveThemes={saveThemesAndKeep}
            onClose={() => setThemeBuilderCtx((c) => ({ ...c, open: false }))}
          />
        </Suspense>
      )}

      {showSongEditor.open && (
        <Suspense fallback={null}>
          <SongEditorModal
            initialSong={showSongEditor.song}
            categories={categories}
            onSaved={async (id) => {
              const [cats, list] = await Promise.all([
                apiGet<string[]>("/api/songs/categories"),
                apiGet<SongSummary[]>("/api/songs?limit=350"),
              ]);
              setCategories(cats);
              setSongsList(list);
              await openSong(id, false);
              notify("Song saved");
            }}
            onClose={() => setShowSongEditor({ open: false, song: null })}
          />
        </Suspense>
      )}

      {showChordsModal && (
        <Suspense fallback={null}>
          <ChordsModal activeSong={activeSong} onClose={() => setShowChordsModal(false)} />
        </Suspense>
      )}

      {showBibleSelect && config && (
        <Suspense fallback={null}>
          <BibleSelectVersionModal
            config={config}
            bibles={bibles}
            onSaveConfig={saveConfig}
            onClose={() => setShowBibleSelect(false)}
          />
        </Suspense>
      )}

      {showBibleManage && (
        <Suspense fallback={null}>
          <BibleManageVersionModal
            bibles={bibles}
            initialTab={bibleManageTab}
            onChanged={refreshBootstrap}
            onClose={() => setShowBibleManage(false)}
          />
        </Suspense>
      )}

      {relatedModal.open && (
        <Suspense fallback={null}>
          <RelatedVersesModal
            title={relatedModal.title}
            items={relatedModal.items}
            onSelectVerse={(b, c, v) => presentVerse(b, c, v)}
            onClose={() => setRelatedModal({ open: false, title: "", items: [] })}
          />
        </Suspense>
      )}

      {showBackendModal && (
        <Suspense fallback={null}>
          <BackendConnectModal
            currentBackendUrl={backendUrl}
            connected={connected}
            onSwitched={(nextUrl) =>
              notify(nextUrl ? `Switched backend to ${formatBackendLabel(nextUrl)}` : "Switched to Local PC backend")
            }
            onClose={() => setShowBackendModal(false)}
          />
        </Suspense>
      )}

      {showAbout && (
        <div className="modal d-block show" tabIndex={-1} style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
          <div className="modal-dialog">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">About GloryCast</h5>
                <button type="button" className="btn-close" aria-label="Close" onClick={() => setShowAbout(false)} />
              </div>
              <div className="modal-body small">
                <p>
                  Standalone Rust &amp; WebKit presentation workstation for church worship —
                  featuring independent local Bible/Song/Media libraries, Live Monitor View, Studio
                  Theme Builder, OBS Live Stream Overlay, and Phone Remote Control.
                </p>
                {dataDir && <div className="text-body-secondary">Library Data: {dataDir}</div>}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowAbout(false)}
                >
                  CLOSE
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
