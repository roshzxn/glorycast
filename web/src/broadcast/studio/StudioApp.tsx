import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Columns2,
  Eye,
  EyeOff,
  Keyboard,
  Layers,
  LayoutTemplate,
  MonitorPlay,
  Palette,
  PhoneCall,
  Radio,
  Redo2,
  Share2,
  Sliders,
  Square,
  Type,
  Undo2,
  UserCheck,
  Zap,
} from "lucide-react";
import { apiJson, resolveBroadcastAssetUrl } from "../lib/api";
import { CustomFontStyles } from "../lib/CustomFontStyles";
import { useStudioSocket } from "../lib/useStudioSocket";
import { OverlayStage, type OverlayLayerMode } from "../overlays/OverlayStage";
import "../styles/fonts.css";
import "../styles/overlays.css";
import "../styles/studio.css";
import {
  BUILTIN_LAYER_PRESETS,
  applyLayerPresetToState,
  applyPresetToState,
  createInitialBannerConfig,
  extractLayerPresetPatch,
} from "../shared/presets";
import type {
  LayerPreset,
  LayerPresetKind,
  OverlayPreset,
  OverlaySourceId,
  StudioState,
} from "../shared/types";
import { BannerPanel } from "./BannerPanel";
import { ContactPanel } from "./ContactPanel";
import {
  ContactStatusPill,
  ContactTransportControls,
} from "./ContactStatusWidgets";
import { ExportPanel } from "./ExportPanel";
import { InteractiveObsStage } from "./InteractiveObsStage";
import type { LayerPresetControls } from "./LayerPresetsBar";
import { LowerThirdPanel } from "./LowerThirdPanel";
import { ObsSourcesDock } from "./ObsSourcesDock";
import { PresetsPanel } from "./PresetsPanel";
import { compensateTransitionClearance, type StageBox } from "./sceneGeometry";
import { TickerPanel } from "./TickerPanel";

type StudioTab = "presets" | "ticker" | "lower_third" | "contact" | "banner" | "export";
type StageBackdrop = "sanctuary" | "bright" | "checker" | "green";
type TransitionStyle = "fade" | "cut";

function stateComparableSignature(s: StudioState): string {
  return JSON.stringify({
    activePresetId: s.activePresetId,
    activeLayerPresets: s.activeLayerPresets ?? {},
    theme: s.theme,
    ticker: s.ticker,
    lowerThird: { ...s.lowerThird, trigger: null },
    contact: { ...s.contact, trigger: null },
    banner: s.banner ?? null,
    scene: s.scene ?? null,
  });
}

export function StudioApp({ embedded = false }: { embedded?: boolean }) {
  const { snapshot, connected, serverOffsetMs, setSnapshot } = useStudioSocket();
  const [tab, setTab] = useState<StudioTab>("presets");
  const [backdrop, setBackdrop] = useState<StageBackdrop>("sanctuary");
  const [previewLayer, setPreviewLayer] = useState<OverlayLayerMode>("master");
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [selectedSource, setSelectedSource] = useState<OverlaySourceId | null>(null);
  const [showSafeGrid, setShowSafeGrid] = useState(false);
  const [ghostSources, setGhostSources] = useState<Record<OverlaySourceId, boolean>>({
    banner: false,
    ticker: false,
    lowerThird: false,
    contact: false,
  });
  const [measuredBoxes, setMeasuredBoxes] = useState<Partial<Record<OverlaySourceId, StageBox>>>({});

  // OBS Studio Mode (Preview vs Program)
  const [studioMode, setStudioMode] = useState(true);
  const [transitionStyle, setTransitionStyle] = useState<TransitionStyle>("fade");
  const [previewDraft, setPreviewDraft] = useState<StudioState | null>(null);
  const [programFlash, setProgramFlash] = useState(false);

  // Undo / Redo History Stack
  const [historyPast, setHistoryPast] = useState<StudioState[]>([]);
  const [historyFuture, setHistoryFuture] = useState<StudioState[]>([]);
  const lastHistoryAtRef = useRef<number>(0);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Initialize Preview once from server snapshot, and keep uploaded assets in sync
  useEffect(() => {
    if (!snapshot) return;
    setPreviewDraft((prev) => {
      if (!prev) return snapshot.state;
      return {
        ...prev,
        logos: snapshot.state.logos,
        customFonts: snapshot.state.customFonts,
      };
    });
  }, [snapshot]);

  const programState = snapshot?.state ?? null;
  const workingState = studioMode ? (previewDraft ?? programState) : programState;

  const hasPendingPreviewChanges = useMemo(() => {
    if (!studioMode || !previewDraft || !programState) return false;
    return stateComparableSignature(previewDraft) !== stateComparableSignature(programState);
  }, [studioMode, previewDraft, programState]);

  const recordUndoPoint = useCallback((prevState: StudioState, coalesce = false) => {
    const now = Date.now();
    if (coalesce && now - lastHistoryAtRef.current < 450) {
      lastHistoryAtRef.current = now;
      return;
    }
    lastHistoryAtRef.current = now;
    setHistoryPast((past) => [...past.slice(-49), prevState]);
    setHistoryFuture([]);
  }, []);

  const handleUndo = useCallback(async () => {
    if (historyPast.length === 0 || !workingState) return;
    const prev = historyPast[historyPast.length - 1];
    setHistoryPast((p) => p.slice(0, -1));
    setHistoryFuture((f) => [workingState, ...f.slice(0, 49)]);
    if (studioMode) {
      setPreviewDraft(prev);
      setStatusNote("Undid Preview change.");
    } else {
      const updated = await apiJson("/api/state", "PUT", {
        activePresetId: prev.activePresetId,
        activeLayerPresets: prev.activeLayerPresets,
        theme: prev.theme,
        ticker: prev.ticker,
        lowerThird: prev.lowerThird,
        contact: { ...prev.contact, loop: false },
        scene: prev.scene,
      });
      setSnapshot(updated);
      setStatusNote("Undid change.");
    }
  }, [historyPast, workingState, studioMode, setSnapshot]);

  const handleRedo = useCallback(async () => {
    if (historyFuture.length === 0 || !workingState) return;
    const next = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((p) => [...p.slice(-49), workingState]);
    if (studioMode) {
      setPreviewDraft(next);
      setStatusNote("Redid Preview change.");
    } else {
      const updated = await apiJson("/api/state", "PUT", {
        activePresetId: next.activePresetId,
        activeLayerPresets: next.activeLayerPresets,
        theme: next.theme,
        ticker: next.ticker,
        lowerThird: next.lowerThird,
        contact: { ...next.contact, loop: false },
        scene: next.scene,
      });
      setSnapshot(updated);
      setStatusNote("Redid change.");
    }
  }, [historyFuture, workingState, studioMode, setSnapshot]);

  const transitionRef = useRef<() => void>(() => {});
  const broadcastShortcutRef = useRef<(e: KeyboardEvent) => void>(() => {});

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          (target.tagName === "INPUT" &&
            (target as HTMLInputElement).type !== "range" &&
            (target as HTMLInputElement).type !== "checkbox"));
      if (inEditable) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod) {
        if (key === "z" && !e.shiftKey) {
          e.preventDefault();
          void handleUndo();
        } else if (key === "y" || (key === "z" && e.shiftKey)) {
          e.preventDefault();
          void handleRedo();
        } else if (e.key === "Enter" && studioMode) {
          e.preventDefault();
          transitionRef.current();
        }
        return;
      }

      if (e.altKey) return;
      broadcastShortcutRef.current(e);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo, studioMode]);

  const pendingLivePatchRef = useRef<Partial<StudioState> | null>(null);
  const livePatchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (livePatchTimerRef.current !== null) {
        window.clearTimeout(livePatchTimerRef.current);
      }
    };
  }, []);

  if (!snapshot || !programState || !workingState) {
    return (
      <div className="studio-shell" style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ color: "#94a3b8", fontSize: "14px" }}>
          Connecting to Berachah OBS Studio server...
        </div>
      </div>
    );
  }

  const allLayerPresets =
    snapshot.layerPresets && snapshot.layerPresets.length > 0
      ? snapshot.layerPresets
      : BUILTIN_LAYER_PRESETS;

  const activeContactId =
    workingState.contact.activeItemId ?? workingState.contact.items[0]?.id ?? "";
  const activeLtId =
    workingState.lowerThird.activeItemId ?? workingState.lowerThird.items[0]?.id ?? "";
  const programContactId =
    programState.contact.activeItemId ?? programState.contact.items[0]?.id ?? "";
  const programLtId =
    programState.lowerThird.activeItemId ?? programState.lowerThird.items[0]?.id ?? "";

  async function patchState(patch: Partial<StudioState>) {
    const currentWorking = workingState!;
    recordUndoPoint(currentWorking, true);
    if (studioMode) {
      setPreviewDraft((prev) => {
        const base = prev ?? programState!;
        return {
          ...base,
          ...patch,
          updatedAtMs: Date.now(),
        };
      });
      return;
    }
    const optimisticState: StudioState = {
      ...programState!,
      ...patch,
      updatedAtMs: Date.now(),
    };
    setSnapshot({
      ...snapshot!,
      state: optimisticState,
    });
    pendingLivePatchRef.current = {
      ...(pendingLivePatchRef.current ?? {}),
      ...patch,
    };
    if (livePatchTimerRef.current !== null) {
      window.clearTimeout(livePatchTimerRef.current);
    }
    livePatchTimerRef.current = window.setTimeout(() => {
      const queued = pendingLivePatchRef.current;
      pendingLivePatchRef.current = null;
      livePatchTimerRef.current = null;
      if (!queued) return;
      void apiJson("/api/state", "PUT", queued).then(setSnapshot);
    }, 75);
  }

  async function handleTransitionToProgram(onlyLayer?: OverlaySourceId) {
    if (!previewDraft) return;
    const now = Date.now() + serverOffsetMs;
    const targetTickerWillBeUsed = !onlyLayer || onlyLayer === "ticker";
    const { ltOffsetYDelta, contactOffsetYDelta } = compensateTransitionClearance(
      previewDraft,
      programState!.ticker,
      previewLayer,
      targetTickerWillBeUsed
    );

    let nextLt = onlyLayer && onlyLayer !== "lowerThird"
      ? programState!.lowerThird
      : {
          ...previewDraft.lowerThird,
          offsetY: previewDraft.lowerThird.offsetY + ltOffsetYDelta,
        };

    if (!onlyLayer || onlyLayer === "lowerThird") {
      const visChanged = previewDraft.lowerThird.visible !== programState!.lowerThird.visible;
      const itemChangedWhileVisible =
        previewDraft.lowerThird.visible &&
        previewDraft.lowerThird.activeItemId !== programState!.lowerThird.activeItemId;

      if (visChanged || itemChangedWhileVisible) {
        const itemId =
          previewDraft.lowerThird.activeItemId ??
          previewDraft.lowerThird.items[0]?.id ??
          "";
        nextLt = {
          ...nextLt,
          trigger: {
            id: crypto.randomUUID(),
            itemId,
            startedAtMs: now,
            action: previewDraft.lowerThird.visible ? "show" : "hide",
            autoHideSec: previewDraft.lowerThird.visible
              ? previewDraft.lowerThird.autoHideSec
              : 0,
          },
        };
      }
    }

    const nextContact = {
      ...previewDraft.contact,
      offsetY: previewDraft.contact.offsetY + contactOffsetYDelta,
      trigger: programState!.contact.trigger,
      loop: false as const,
    };

    const payload: Partial<StudioState> = onlyLayer
      ? onlyLayer === "ticker"
        ? {
            ticker: previewDraft.ticker,
            activeLayerPresets: {
              ...(programState!.activeLayerPresets ?? {}),
              ticker: previewDraft.activeLayerPresets?.ticker,
            },
            scene: previewDraft.scene,
          }
        : onlyLayer === "banner"
          ? {
              banner: previewDraft.banner ?? createInitialBannerConfig(),
              activeLayerPresets: {
                ...(programState!.activeLayerPresets ?? {}),
                banner: previewDraft.activeLayerPresets?.banner,
              },
              scene: previewDraft.scene,
            }
          : onlyLayer === "lowerThird"
            ? {
                lowerThird: nextLt,
                activeLayerPresets: {
                  ...(programState!.activeLayerPresets ?? {}),
                  lowerThird: previewDraft.activeLayerPresets?.lowerThird,
                },
                scene: previewDraft.scene,
              }
            : {
                contact: nextContact,
                activeLayerPresets: {
                  ...(programState!.activeLayerPresets ?? {}),
                  contact: previewDraft.activeLayerPresets?.contact,
                },
                scene: previewDraft.scene,
              }
      : {
          activePresetId: previewDraft.activePresetId,
          activeLayerPresets: previewDraft.activeLayerPresets,
          theme: previewDraft.theme,
          ticker: previewDraft.ticker,
          lowerThird: nextLt,
          contact: nextContact,
          banner: previewDraft.banner ?? createInitialBannerConfig(),
          scene: previewDraft.scene,
        };

    const updated = await apiJson("/api/state", "PUT", payload);
    setSnapshot(updated);
    if (!onlyLayer) {
      setPreviewDraft(updated.state);
    } else if (ltOffsetYDelta !== 0 || contactOffsetYDelta !== 0) {
      setPreviewDraft((prev) =>
        prev
          ? {
              ...prev,
              lowerThird:
                onlyLayer === "lowerThird"
                  ? { ...prev.lowerThird, offsetY: updated.state.lowerThird.offsetY }
                  : prev.lowerThird,
              contact:
                onlyLayer === "contact"
                  ? { ...prev.contact, offsetY: updated.state.contact.offsetY }
                  : prev.contact,
            }
          : prev
      );
    }
    if (transitionStyle === "fade") {
      setProgramFlash(true);
      window.setTimeout(() => setProgramFlash(false), 360);
    }
    setStatusNote(
      onlyLayer
        ? `Pushed ${onlyLayer === "banner" ? "Banner" : onlyLayer === "ticker" ? "Ticker" : onlyLayer === "lowerThird" ? "Lower-Third" : "Contact"} to Program LIVE.`
        : `Transitioned Preview → Program (${transitionStyle.toUpperCase()}).`
    );
  }

  function handlePullProgramToPreview() {
    if (previewDraft) recordUndoPoint(previewDraft, false);
    setPreviewDraft(programState!);
    setStatusNote("Synced Preview ← Program.");
  }

  async function handleApplyPreset(presetId: string) {
    recordUndoPoint(workingState!, false);
    if (studioMode) {
      const preset = (snapshot!.presets ?? []).find((p) => p.id === presetId);
      if (!preset) return;
      setPreviewDraft((prev) => applyPresetToState(prev ?? programState!, preset));
      setStatusNote(`Staged theme "${preset.name}" in Preview.`);
      return;
    }
    const updated = await apiJson("/api/presets/apply", "POST", { presetId });
    setSnapshot(updated);
    setStatusNote("Preset applied live.");
  }

  async function handleApplyLayerPreset(preset: LayerPreset) {
    recordUndoPoint(workingState!, false);
    if (studioMode) {
      setPreviewDraft((prev) => applyLayerPresetToState(prev ?? programState!, preset));
      setGhostSources((prev) => ({ ...prev, [preset.layer]: true }));
      setSelectedSource(preset.layer);
      setStatusNote(`Staged "${preset.name}" in Preview.`);
      return;
    }
    const updated = await apiJson("/api/layer-presets/apply", "POST", {
      presetId: preset.id,
    });
    setSnapshot(updated);
    setStatusNote(`Applied "${preset.name}" live.`);
  }

  async function handleInheritGlobalTheme(layer: LayerPresetKind) {
    const nextActive = { ...(workingState!.activeLayerPresets ?? {}) };
    delete nextActive[layer];
    if (layer === "ticker") {
      await patchState({
        activeLayerPresets: nextActive,
        ticker: {
          ...workingState!.ticker,
          style: { ...workingState!.ticker.style, useCustomColors: false },
        },
      });
    } else if (layer === "lowerThird") {
      await patchState({
        activeLayerPresets: nextActive,
        lowerThird: {
          ...workingState!.lowerThird,
          style: { ...workingState!.lowerThird.style, useCustomColors: false },
        },
      });
    } else if (layer === "banner") {
      const curBanner = workingState!.banner ?? createInitialBannerConfig();
      await patchState({
        activeLayerPresets: nextActive,
        banner: {
          ...curBanner,
          style: { ...curBanner.style, useCustomColors: false },
        },
      });
    } else {
      await patchState({
        activeLayerPresets: nextActive,
        contact: {
          ...workingState!.contact,
          style: { ...workingState!.contact.style, useCustomColors: false },
          loop: false,
        },
      });
    }
    setStatusNote(`Set ${layer} to inherit All-Layer Theme.`);
  }

  async function handleSaveLayerPreset(
    layer: LayerPresetKind,
    name: string,
    description: string
  ) {
    const patch = extractLayerPresetPatch(workingState!, layer);
    const updated = await apiJson("/api/layer-presets", "POST", {
      layer,
      name,
      description,
      patch,
    });
    setSnapshot(updated);
    const savedId = updated.state.activeLayerPresets?.[layer];
    if (studioMode && savedId) {
      setPreviewDraft((prev) =>
        prev
          ? {
              ...prev,
              activeLayerPresets: {
                ...(prev.activeLayerPresets ?? {}),
                [layer]: savedId,
              },
            }
          : prev
      );
    }
    setStatusNote(`Saved ${layer} preset "${name}".`);
  }

  async function handleUpdateLayerPreset(
    id: string,
    name: string,
    description: string
  ) {
    const existing = allLayerPresets.find((p) => p.id === id);
    if (!existing) return;
    const patch = extractLayerPresetPatch(workingState!, existing.layer);
    const updated = await apiJson(`/api/layer-presets/${id}`, "PUT", {
      name,
      description,
      patch,
    });
    setSnapshot(updated);
    setStatusNote(`Updated "${name}".`);
  }

  async function handleDeleteLayerPreset(id: string) {
    const updated = await apiJson(`/api/layer-presets/${id}`, "DELETE");
    setSnapshot(updated);
    setStatusNote("Deleted custom layer preset.");
  }

  const layerPresetControls: LayerPresetControls = {
    presets: allLayerPresets,
    activeLayerPresets: workingState.activeLayerPresets,
    onApplyLayerPreset: handleApplyLayerPreset,
    onSaveLayerPreset: handleSaveLayerPreset,
    onUpdateLayerPreset: handleUpdateLayerPreset,
    onDeleteLayerPreset: handleDeleteLayerPreset,
    onInheritGlobalTheme: handleInheritGlobalTheme,
  };

  async function handlePanicClear() {
    const updated = await apiJson("/api/panic-clear", "POST");
    setSnapshot(updated);
    setStatusNote("Cleared all Program overlays.");
  }

  async function handleContactTrigger(
    itemId: string,
    action: "play" | "pause" | "resume" | "force_out" | "pin"
  ) {
    const updated = await apiJson("/api/contact/trigger", "POST", {
      itemId,
      action,
    });
    setSnapshot(updated);
    if (action === "play") setStatusNote("Contact No. triggered LIVE (Play-Once, no loop).");
    else if (action === "pause") setStatusNote("Contact No. paused on air.");
    else if (action === "resume") setStatusNote("Contact No. resumed.");
  }

  async function handleToggleWorkingSourceVisibility(id: OverlaySourceId) {
    if (studioMode) {
      if (id === "banner") {
        const curBanner = workingState!.banner ?? createInitialBannerConfig();
        await patchState({ banner: { ...curBanner, visible: !curBanner.visible } });
        return;
      }
      if (id === "ticker") {
        await patchState({ ticker: { ...workingState!.ticker, visible: !workingState!.ticker.visible } });
        return;
      }
      if (id === "lowerThird") {
        await patchState({
          lowerThird: { ...workingState!.lowerThird, visible: !workingState!.lowerThird.visible },
        });
        return;
      }
      // For Contact in Studio Mode preview: toggle ghost or pin live
      setGhostSources((prev) => ({ ...prev, contact: !prev.contact }));
      return;
    }

    if (id === "banner") {
      const updated = await apiJson("/api/banner/toggle", "POST");
      setSnapshot(updated);
      return;
    }
    if (id === "ticker") {
      const updated = await apiJson("/api/ticker/toggle", "POST");
      setSnapshot(updated);
      return;
    }
    if (id === "lowerThird") {
      const updated = programState!.lowerThird.visible
        ? await apiJson("/api/lower-third/hide", "POST")
        : await apiJson("/api/lower-third/show", "POST", { itemId: programLtId });
      setSnapshot(updated);
      return;
    }
    if (programState!.contact.trigger) {
      await handleContactTrigger(programContactId, "force_out");
    } else {
      await handleContactTrigger(programContactId, "pin");
    }
  }

  function handleToggleGhost(id: OverlaySourceId) {
    setGhostSources((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function handleToggleLock(id: OverlaySourceId) {
    const curScene = workingState!.scene ?? {
      order: ["banner", "ticker", "contact", "lowerThird"] as OverlaySourceId[],
      locked: { banner: false, ticker: false, lowerThird: false, contact: false },
    };
    await patchState({
      scene: {
        ...curScene,
        locked: {
          ...curScene.locked,
          [id]: !curScene.locked[id],
        },
      },
    });
  }

  async function handleMoveOrder(id: OverlaySourceId, dir: "up" | "down") {
    const curScene = workingState!.scene ?? {
      order: ["banner", "ticker", "contact", "lowerThird"] as OverlaySourceId[],
      locked: { banner: false, ticker: false, lowerThird: false, contact: false },
    };
    const nextOrder = [...curScene.order];
    const idx = nextOrder.indexOf(id);
    if (idx === -1) return;
    const swapIdx = dir === "up" ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= nextOrder.length) return;
    [nextOrder[idx], nextOrder[swapIdx]] = [nextOrder[swapIdx], nextOrder[idx]];
    await patchState({
      scene: {
        ...curScene,
        order: nextOrder,
      },
    });
  }

  function handleEditSourceTab(id: OverlaySourceId) {
    if (id === "banner") setTab("banner");
    else if (id === "ticker") setTab("ticker");
    else if (id === "lowerThird") setTab("lower_third");
    else setTab("contact");
  }

  transitionRef.current = () => {
    void handleTransitionToProgram();
  };

  broadcastShortcutRef.current = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    if (e.key === "?" || (e.shiftKey && e.key === "/")) {
      e.preventDefault();
      setShowShortcuts((v) => !v);
      return;
    }
    if (e.key === "Escape" && showShortcuts) {
      e.preventDefault();
      setShowShortcuts(false);
      return;
    }
    if (e.key === "Escape" && e.shiftKey) {
      e.preventDefault();
      void handlePanicClear();
      return;
    }
    if (key === "g") {
      e.preventDefault();
      setShowSafeGrid((v) => !v);
      return;
    }
    if (key === "m") {
      e.preventDefault();
      setStudioMode((v) => !v);
      setPreviewDraft((prev) => prev ?? programState);
      return;
    }
    if (key === "t") {
      e.preventDefault();
      if (e.shiftKey || !studioMode) {
        void apiJson("/api/ticker/toggle", "POST").then(setSnapshot);
      } else {
        void patchState({
          ticker: { ...workingState.ticker, visible: !workingState.ticker.visible },
        });
      }
      return;
    }
    if (key === "n") {
      e.preventDefault();
      if (e.shiftKey || !studioMode) {
        void (programState.lowerThird.visible
          ? apiJson("/api/lower-third/hide", "POST")
          : apiJson("/api/lower-third/show", "POST", { itemId: programLtId })
        ).then(setSnapshot);
      } else {
        void patchState({
          lowerThird: {
            ...workingState.lowerThird,
            visible: !workingState.lowerThird.visible,
          },
        });
      }
      return;
    }
    if (key === "p") {
      e.preventDefault();
      if (e.shiftKey) {
        void handleContactTrigger(
          programContactId,
          programState.contact.trigger ? "force_out" : "pin"
        );
      } else {
        void handleContactTrigger(programContactId, "play");
      }
      return;
    }
    if (key === "b") {
      e.preventDefault();
      if (e.shiftKey || !studioMode) {
        void apiJson("/api/banner/toggle", "POST").then(setSnapshot);
      } else {
        const curBanner = workingState.banner ?? createInitialBannerConfig();
        void patchState({ banner: { ...curBanner, visible: !curBanner.visible } });
      }
      return;
    }
    if (key === "1") setTab("presets");
    else if (key === "2") setTab("ticker");
    else if (key === "3") setTab("lower_third");
    else if (key === "4") setTab("contact");
    else if (key === "5") setTab("banner");
    else if (key === "6") setTab("export");
  };

  return (
    <div className={`studio-shell${embedded ? " is-embedded" : ""}`}>
      <CustomFontStyles fonts={programState.customFonts ?? []} />
      <header className="studio-header">
        <div className="studio-brand">
          <img
            src={resolveBroadcastAssetUrl(programState.logos[0]?.url ?? "/assets/berachah-logo.png")}
            alt="Berachah Logo"
          />
          <div>
            <div style={{ fontSize: embedded ? "14px" : "16px", fontWeight: 800, letterSpacing: "-0.01em" }}>
              Berachah OBS Broadcast Studio
            </div>
            {!embedded && (
              <div style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                Jesus Came Ministries • Rust Axum Server &amp; GPU-Smooth Overlays
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          {statusNote && (
            <span style={{ fontSize: "12px", color: "#7dd3fc" }}>{statusNote}</span>
          )}
          <button
            type="button"
            className="btn btn-sm"
            disabled={historyPast.length === 0}
            onClick={() => void handleUndo()}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={13} /> Undo{historyPast.length > 0 ? ` (${historyPast.length})` : ""}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={historyFuture.length === 0}
            onClick={() => void handleRedo()}
            title="Redo (Ctrl+Y or Ctrl+Shift+Z)"
          >
            <Redo2 size={13} /> Redo
          </button>
          <button
            type="button"
            className={`btn btn-sm ${studioMode ? "btn-primary" : ""}`}
            onClick={() => {
              setStudioMode((v) => !v);
              setPreviewDraft((prev) => prev ?? programState);
            }}
            title="Toggle OBS Studio Mode (Preview + Program) vs Single Live Stage"
          >
            <Columns2 size={13} />
            {studioMode ? "Studio Mode: Preview + Program" : "Single Live Stage"}
          </button>
          <span className={`pill-badge ${connected ? "pill-onair" : "pill-warn"}`}>
            <Radio size={12} /> {connected ? "WS LIVE SYNC" : "RECONNECTING"}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowShortcuts(true)}
            title="Keyboard Shortcuts (?)"
          >
            <Keyboard size={13} /> Shortcuts
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              const lanUrl = `${snapshot.urls.lanBase}/?mode=broadcast`;
              void navigator.clipboard?.writeText(lanUrl);
              setStatusNote(`Copied LAN Studio URL: ${lanUrl}`);
            }}
            title={`Copy LAN Controller URL (${snapshot.urls.lanBase}/?mode=broadcast)`}
          >
            <Radio size={13} /> Copy LAN URL
          </button>
          <a
            href={resolveBroadcastAssetUrl("/overlay")}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm"
            style={{ textDecoration: "none" }}
          >
            <Share2 size={13} /> Open /overlay
          </a>
          <button type="button" className="btn btn-danger btn-sm" onClick={handlePanicClear}>
            <Square size={13} /> Clear All
          </button>
        </div>
      </header>

      {/* OBS STUDIO MODE: 2-UP PREVIEW + TRANSITION + PROGRAM */}
      {studioMode && (
        <section className="obs-studio-mode-deck">
          {/* Left: PREVIEW (Interactive) */}
          <div className="studio-panel obs-stage-card obs-preview-card">
            <div className="obs-stage-card-header">
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span className="pill-badge pill-preview">PREVIEW</span>
                <span style={{ fontSize: "12px", fontWeight: 700, color: "#e2e8f0" }}>
                  Edit &amp; Stage (Off-Air)
                </span>
                {hasPendingPreviewChanges ? (
                  <span className="pill-badge pill-warn" style={{ fontSize: "10px", padding: "2px 7px" }}>
                    Pending Transition
                  </span>
                ) : (
                  <span className="pill-badge pill-idle" style={{ fontSize: "10px", padding: "2px 7px" }}>
                    Synced
                  </span>
                )}
              </div>

              <div style={{ display: "flex", gap: "6px" }}>
                <select
                  className="select"
                  style={{ width: "auto", padding: "4px 7px", fontSize: "11.5px" }}
                  value={previewLayer}
                  onChange={(e) => setPreviewLayer(e.target.value as OverlayLayerMode)}
                >
                  <option value="master">Master (All)</option>
                  <option value="banner">Banner Only</option>
                  <option value="ticker">Ticker Only</option>
                  <option value="lower-third">Lower-Third Only</option>
                  <option value="contact">Contact Only</option>
                </select>
                <select
                  className="select"
                  style={{ width: "auto", padding: "4px 7px", fontSize: "11.5px" }}
                  value={backdrop}
                  onChange={(e) => setBackdrop(e.target.value as StageBackdrop)}
                >
                  <option value="sanctuary">Sanctuary Dark</option>
                  <option value="bright">Bright Stage</option>
                  <option value="checker">Transparent Grid</option>
                  <option value="green">Chroma Green</option>
                </select>
              </div>
            </div>

            <div className="obs-studio-lite">
              <InteractiveObsStage
                state={workingState}
                layerMode={previewLayer}
                serverOffsetMs={serverOffsetMs}
                backdrop={backdrop}
                selectedSource={selectedSource}
                ghostSources={ghostSources}
                showSafeGrid={showSafeGrid}
                onSelectSource={setSelectedSource}
                onCommitPatch={patchState}
                onToggleLive={handleToggleWorkingSourceVisibility}
                onToggleGhost={handleToggleGhost}
                onToggleLock={handleToggleLock}
                onMoveOrder={handleMoveOrder}
                onEditSourceTab={handleEditSourceTab}
                onBoxesMeasured={setMeasuredBoxes}
              />
            </div>

            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                className={`btn btn-sm ${workingState.ticker.visible ? "btn-primary" : ""}`}
                onClick={() =>
                  void patchState({
                    ticker: { ...workingState.ticker, visible: !workingState.ticker.visible },
                  })
                }
              >
                {workingState.ticker.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                Preview Ticker: {workingState.ticker.visible ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${workingState.lowerThird.visible ? "btn-primary" : ""}`}
                onClick={() =>
                  void patchState({
                    lowerThird: {
                      ...workingState.lowerThird,
                      visible: !workingState.lowerThird.visible,
                    },
                  })
                }
              >
                <UserCheck size={13} />
                Preview Name: {workingState.lowerThird.visible ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${ghostSources.contact ? "btn-primary" : ""}`}
                onClick={() => handleToggleGhost("contact")}
              >
                <PhoneCall size={13} />
                Preview Contact Box
              </button>
              <button
                type="button"
                className={`btn btn-sm ${workingState.banner?.visible ? "btn-primary" : ""}`}
                onClick={() => {
                  const curBanner = workingState.banner ?? createInitialBannerConfig();
                  void patchState({ banner: { ...curBanner, visible: !curBanner.visible } });
                }}
              >
                <LayoutTemplate size={13} />
                Preview Banner: {workingState.banner?.visible ? "ON" : "OFF"}
              </button>
            </div>
          </div>

          {/* Center: OBS TRANSITION COLUMN */}
          <div className="obs-transition-col">
            <button
              type="button"
              className={`btn obs-transition-btn ${hasPendingPreviewChanges ? "has-changes" : ""}`}
              onClick={() => void handleTransitionToProgram()}
              title="Send Preview scene live to Program & /overlay"
            >
              <Zap size={16} />
              <span>Transition</span>
              <ArrowRight size={15} />
            </button>

            <div style={{ display: "flex", gap: "4px", width: "100%" }}>
              <button
                type="button"
                className={`btn btn-sm ${transitionStyle === "fade" ? "btn-primary" : ""}`}
                style={{ flex: 1, justifyContent: "center" }}
                onClick={() => setTransitionStyle("fade")}
              >
                Fade
              </button>
              <button
                type="button"
                className={`btn btn-sm ${transitionStyle === "cut" ? "btn-primary" : ""}`}
                style={{ flex: 1, justifyContent: "center" }}
                onClick={() => setTransitionStyle("cut")}
              >
                Cut
              </button>
            </div>

            <div className="obs-push-layer-group">
              <div style={{ fontSize: "10px", fontWeight: 700, textTransform: "uppercase", color: "var(--text-muted)", textAlign: "center" }}>
                Push 1 Layer
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handleTransitionToProgram("ticker")}
              >
                Ticker →
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handleTransitionToProgram("lowerThird")}
              >
                Name →
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handleTransitionToProgram("contact")}
              >
                Contact →
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handleTransitionToProgram("banner")}
              >
                Banner →
              </button>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={handlePullProgramToPreview}
              title="Discard staged edits and copy live Program back into Preview"
            >
              <ArrowLeft size={13} /> Pull Live
            </button>
          </div>

          {/* Right: PROGRAM (Live /overlay Output) */}
          <div className={`studio-panel obs-stage-card obs-program-card ${programFlash ? "program-flash" : ""}`}>
            <div className="obs-stage-card-header">
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span className="pill-badge pill-program">
                  <MonitorPlay size={11} /> PROGRAM • LIVE
                </span>
                <span className={`pill-badge ${programState.ticker.visible ? "pill-onair" : "pill-idle"}`}>
                  Ticker {programState.ticker.visible ? "ON" : "OFF"}
                </span>
                <span className={`pill-badge ${programState.lowerThird.visible ? "pill-onair" : "pill-idle"}`}>
                  Name {programState.lowerThird.visible ? "ON" : "OFF"}
                </span>
                <ContactStatusPill
                  trigger={programState.contact.trigger}
                  serverOffsetMs={serverOffsetMs}
                />
                <span className={`pill-badge ${programState.banner?.visible ? "pill-onair" : "pill-idle"}`}>
                  Banner {programState.banner?.visible ? "ON" : "OFF"}
                </span>
              </div>
            </div>

            <div className="stage-preview-box obs-studio-lite">
              <OverlayStage
                state={programState}
                layerMode="master"
                serverOffsetMs={serverOffsetMs}
                backdrop={backdrop}
              />
            </div>

            {/* Direct Program Live Transport */}
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                className={`btn btn-sm ${programState.ticker.visible ? "btn-danger" : "btn-live"}`}
                onClick={async () => {
                  const updated = await apiJson("/api/ticker/toggle", "POST");
                  setSnapshot(updated);
                }}
              >
                {programState.ticker.visible ? <EyeOff size={13} /> : <Eye size={13} />}
                {programState.ticker.visible ? "Hide Live Ticker" : "Live Ticker"}
              </button>

              <button
                type="button"
                className={`btn btn-sm ${programState.lowerThird.visible ? "btn-danger" : "btn-live"}`}
                onClick={async () => {
                  const updated = programState.lowerThird.visible
                    ? await apiJson("/api/lower-third/hide", "POST")
                    : await apiJson("/api/lower-third/show", "POST", { itemId: programLtId });
                  setSnapshot(updated);
                }}
              >
                <UserCheck size={13} />
                {programState.lowerThird.visible ? "Hide Live Name" : "Live Name"}
              </button>

              <ContactTransportControls
                trigger={programState.contact.trigger}
                serverOffsetMs={serverOffsetMs}
                activeContactId={programContactId}
                onTrigger={handleContactTrigger}
              />

              <button
                type="button"
                className={`btn btn-sm ${programState.banner?.visible ? "btn-danger" : "btn-live"}`}
                onClick={async () => {
                  const updated = await apiJson("/api/banner/toggle", "POST");
                  setSnapshot(updated);
                }}
              >
                <LayoutTemplate size={13} />
                {programState.banner?.visible ? "Hide Live Banner" : "Live Banner"}
              </button>
            </div>
          </div>
        </section>
      )}

      <main className="studio-grid">
        {/* Left: Sources Dock (or Single Live Stage when Studio Mode is OFF) */}
        <section className="studio-panel stage-sticky">
          {!studioMode && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ fontSize: "13px", fontWeight: 700 }}>1920×1080 Live Stage</span>
                  <span className={`pill-badge ${programState.ticker.visible ? "pill-onair" : "pill-idle"}`}>
                    Ticker {programState.ticker.visible ? "ON" : "OFF"}
                  </span>
                  <span className={`pill-badge ${programState.lowerThird.visible ? "pill-onair" : "pill-idle"}`}>
                    Name {programState.lowerThird.visible ? "ON" : "OFF"}
                  </span>
                  <ContactStatusPill
                    trigger={programState.contact.trigger}
                    serverOffsetMs={serverOffsetMs}
                  />
                  <span className={`pill-badge ${programState.banner?.visible ? "pill-onair" : "pill-idle"}`}>
                    Banner {programState.banner?.visible ? "ON" : "OFF"}
                  </span>
                </div>

                <div style={{ display: "flex", gap: "6px" }}>
                  <select
                    className="select"
                    style={{ width: "auto", padding: "5px 8px", fontSize: "12px" }}
                    value={previewLayer}
                    onChange={(e) => setPreviewLayer(e.target.value as OverlayLayerMode)}
                  >
                    <option value="master">Master (All Layers)</option>
                    <option value="banner">Banner Only</option>
                    <option value="ticker">Ticker Only</option>
                    <option value="lower-third">Lower-Third Only</option>
                    <option value="contact">Contact Only</option>
                  </select>
                  <select
                    className="select"
                    style={{ width: "auto", padding: "5px 8px", fontSize: "12px" }}
                    value={backdrop}
                    onChange={(e) => setBackdrop(e.target.value as StageBackdrop)}
                  >
                    <option value="sanctuary">Sanctuary Dark</option>
                    <option value="bright">Bright Stage</option>
                    <option value="checker">Transparent Grid</option>
                    <option value="green">Chroma Green</option>
                  </select>
                </div>
              </div>

              <div className="obs-studio-lite">
                <InteractiveObsStage
                  state={workingState}
                  layerMode={previewLayer}
                  serverOffsetMs={serverOffsetMs}
                  backdrop={backdrop}
                  selectedSource={selectedSource}
                  ghostSources={ghostSources}
                  showSafeGrid={showSafeGrid}
                  onSelectSource={setSelectedSource}
                  onCommitPatch={patchState}
                  onToggleLive={handleToggleWorkingSourceVisibility}
                  onToggleGhost={handleToggleGhost}
                  onToggleLock={handleToggleLock}
                  onMoveOrder={handleMoveOrder}
                  onEditSourceTab={handleEditSourceTab}
                  onBoxesMeasured={setMeasuredBoxes}
                />
              </div>

              <div className="card-box" style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <button
                  type="button"
                  className={`btn ${programState.ticker.visible ? "btn-danger" : "btn-live"}`}
                  onClick={async () => {
                    const updated = await apiJson("/api/ticker/toggle", "POST");
                    setSnapshot(updated);
                  }}
                >
                  {programState.ticker.visible ? <EyeOff size={14} /> : <Eye size={14} />}
                  {programState.ticker.visible ? "Hide Ticker" : "Ticker ON AIR"}
                </button>

                <button
                  type="button"
                  className={`btn ${programState.lowerThird.visible ? "btn-danger" : "btn-live"}`}
                  onClick={async () => {
                    const updated = programState.lowerThird.visible
                      ? await apiJson("/api/lower-third/hide", "POST")
                      : await apiJson("/api/lower-third/show", "POST", { itemId: activeLtId });
                    setSnapshot(updated);
                  }}
                >
                  <UserCheck size={14} />
                  {programState.lowerThird.visible ? "Hide Name Card" : "Show Name Card"}
                </button>

                <ContactTransportControls
                  trigger={programState.contact.trigger}
                  serverOffsetMs={serverOffsetMs}
                  activeContactId={activeContactId}
                  onTrigger={handleContactTrigger}
                />

                <button
                  type="button"
                  className={`btn ${programState.banner?.visible ? "btn-danger" : "btn-live"}`}
                  onClick={async () => {
                    const updated = await apiJson("/api/banner/toggle", "POST");
                    setSnapshot(updated);
                  }}
                >
                  <LayoutTemplate size={14} />
                  {programState.banner?.visible ? "Hide Banner" : "Banner ON AIR"}
                </button>
              </div>
            </>
          )}

          <ObsSourcesDock
            state={workingState}
            selectedSource={selectedSource}
            ghostSources={ghostSources}
            showSafeGrid={showSafeGrid}
            measuredBoxes={measuredBoxes}
            onSelectSource={setSelectedSource}
            onToggleSafeGrid={() => setShowSafeGrid((v) => !v)}
            onCommitPatch={patchState}
            onToggleLive={handleToggleWorkingSourceVisibility}
            onToggleGhost={handleToggleGhost}
            onToggleLock={handleToggleLock}
            onMoveOrder={handleMoveOrder}
            onEditSourceTab={handleEditSourceTab}
          />
        </section>

        {/* Right: Tabbed Studio Customizer (edits Preview when Studio Mode is ON) */}
        <section className="studio-panel">
          {studioMode && (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "8px",
                marginBottom: "10px",
                padding: "7px 11px",
                borderRadius: "10px",
                background: "rgba(245, 158, 11, 0.1)",
                border: "1px solid rgba(245, 158, 11, 0.28)",
                fontSize: "12px",
                color: "#fde68a",
              }}
            >
              <span>
                Editing <strong>PREVIEW</strong> — changes go live when you click <strong>Transition →</strong>
              </span>
              {hasPendingPreviewChanges && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleTransitionToProgram()}
                >
                  <Zap size={12} /> Go Live Now
                </button>
              )}
            </div>
          )}

          <div className="tab-strip">
            <button
              type="button"
              className={`tab-btn ${tab === "presets" ? "active" : ""}`}
              onClick={() => setTab("presets")}
            >
              <Palette size={14} /> Presets &amp; Style
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === "ticker" ? "active" : ""}`}
              onClick={() => setTab("ticker")}
            >
              <Type size={14} /> Bottom Ticker
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === "lower_third" ? "active" : ""}`}
              onClick={() => setTab("lower_third")}
            >
              <Layers size={14} /> Names &amp; Logo
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === "contact" ? "active" : ""}`}
              onClick={() => setTab("contact")}
            >
              <PhoneCall size={14} /> Contact (No-Loop)
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === "banner" ? "active" : ""}`}
              onClick={() => setTab("banner")}
            >
              <LayoutTemplate size={14} /> Full Banner
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === "export" ? "active" : ""}`}
              onClick={() => setTab("export")}
            >
              <Sliders size={14} /> OBS &amp; Export
            </button>
          </div>

          {tab === "presets" && (
            <PresetsPanel
              state={workingState}
              presets={snapshot.presets ?? []}
              layerPresets={layerPresetControls}
              onApplyPreset={handleApplyPreset}
              onUpdateTheme={(themePatch) =>
                patchState({ theme: { ...workingState.theme, ...themePatch } })
              }
              onSaveCustomPreset={async (name, description) => {
                const updated = await apiJson("/api/presets", "POST", {
                  name,
                  description,
                  theme: workingState.theme,
                });
                setSnapshot(updated);
                setStatusNote(`Saved custom preset "${name}".`);
              }}
              onUpdateCustomPreset={async (id, name, description) => {
                const updated = await apiJson(`/api/presets/${id}`, "PUT", {
                  name,
                  description,
                  theme: workingState.theme,
                });
                setSnapshot(updated);
                setStatusNote(`Updated preset "${name}".`);
              }}
              onDeleteCustomPreset={async (id) => {
                const updated = await apiJson(`/api/presets/${id}`, "DELETE");
                setSnapshot(updated);
              }}
              onImportPresets={async (presets: OverlayPreset[]) => {
                const updated = await apiJson("/api/presets/import", "POST", { presets });
                setSnapshot(updated);
                setStatusNote("Imported custom presets.");
              }}
              onUploadFont={async (family, filename, dataUrl) => {
                const res = await apiJson<{ snapshot: typeof snapshot }>("/api/fonts", "POST", {
                  family,
                  filename,
                  dataUrl,
                });
                setSnapshot(res.snapshot);
                setStatusNote(`Uploaded custom font "${family}".`);
              }}
              onDeleteFont={async (id) => {
                const updated = await apiJson(`/api/fonts/${id}`, "DELETE");
                setSnapshot(updated);
                setStatusNote("Deleted custom font.");
              }}
              onSnapshotUpdated={setSnapshot}
            />
          )}

          {tab === "ticker" && (
            <TickerPanel
              ticker={workingState.ticker}
              customFonts={workingState.customFonts ?? []}
              fallbackTheme={workingState.theme}
              layerPresets={layerPresetControls}
              onUpdateTicker={(patch) =>
                patchState({ ticker: { ...workingState.ticker, ...patch } })
              }
              onToggleTicker={async (visible) => {
                if (studioMode) {
                  await patchState({
                    ticker: {
                      ...workingState.ticker,
                      visible: visible ?? !workingState.ticker.visible,
                    },
                  });
                  return;
                }
                const updated = await apiJson("/api/ticker/toggle", "POST", {
                  visible,
                });
                setSnapshot(updated);
              }}
              onSnapshotUpdated={setSnapshot}
            />
          )}

          {tab === "lower_third" && (
            <LowerThirdPanel
              config={workingState.lowerThird}
              logos={workingState.logos}
              customFonts={workingState.customFonts ?? []}
              fallbackTheme={workingState.theme}
              layerPresets={layerPresetControls}
              onUpdateConfig={(patch) =>
                patchState({ lowerThird: { ...workingState.lowerThird, ...patch } })
              }
              onShowSpeaker={async (itemId) => {
                if (studioMode) {
                  await patchState({
                    lowerThird: {
                      ...workingState.lowerThird,
                      activeItemId: itemId || workingState.lowerThird.activeItemId,
                      visible: true,
                    },
                  });
                  return;
                }
                const updated = await apiJson("/api/lower-third/show", "POST", {
                  itemId,
                });
                setSnapshot(updated);
              }}
              onHideSpeaker={async () => {
                if (studioMode) {
                  await patchState({
                    lowerThird: { ...workingState.lowerThird, visible: false },
                  });
                  return;
                }
                const updated = await apiJson("/api/lower-third/hide", "POST");
                setSnapshot(updated);
              }}
              onUploadLogo={async (name, dataUrl) => {
                const res = await apiJson<{ snapshot: typeof snapshot }>("/api/logos", "POST", {
                  name,
                  dataUrl,
                });
                setSnapshot(res.snapshot);
                setStatusNote(`Uploaded logo "${name}".`);
              }}
              onDeleteLogo={async (id) => {
                const updated = await apiJson(`/api/logos/${id}`, "DELETE");
                setSnapshot(updated);
              }}
              onSnapshotUpdated={setSnapshot}
            />
          )}

          {tab === "contact" && (
            <ContactPanel
              config={workingState.contact}
              logos={workingState.logos}
              customFonts={workingState.customFonts ?? []}
              serverOffsetMs={serverOffsetMs}
              fallbackTheme={workingState.theme}
              layerPresets={layerPresetControls}
              onUpdateConfig={(patch) =>
                patchState({ contact: { ...workingState.contact, ...patch, loop: false } })
              }
              onTriggerContact={handleContactTrigger}
              onSnapshotUpdated={setSnapshot}
            />
          )}

          {tab === "banner" && (
            <BannerPanel
              config={workingState.banner}
              logos={workingState.logos}
              customFonts={workingState.customFonts ?? []}
              fallbackTheme={workingState.theme}
              layerPresets={layerPresetControls}
              onUpdateConfig={async (patch) => {
                const curBanner = workingState.banner ?? createInitialBannerConfig();
                await patchState({ banner: { ...curBanner, ...patch } });
              }}
              onToggleBanner={async (visible) => {
                const curBanner = workingState.banner ?? createInitialBannerConfig();
                if (studioMode) {
                  await patchState({
                    banner: { ...curBanner, visible: visible ?? !curBanner.visible },
                  });
                  return;
                }
                const updated = await apiJson("/api/banner/toggle", "POST", { visible });
                setSnapshot(updated);
              }}
              onSnapshotUpdated={setSnapshot}
            />
          )}

          {tab === "export" && (
            <ExportPanel urls={snapshot.urls} activePresetId={workingState.activePresetId} />
          )}
        </section>
      </main>

      {showShortcuts && (
        <div className="obs-modal-backdrop" onClick={() => setShowShortcuts(false)}>
          <div className="obs-modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 800, fontSize: "15px" }}>
                <Keyboard size={16} color="#38bdf8" /> Keyboard Shortcuts
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setShowShortcuts(false)}>
                Close (Esc)
              </button>
            </div>
            <div className="obs-shortcut-grid">
              <div className="obs-shortcut-row"><kbd>Ctrl + Enter</kbd><span>Transition Preview → Program (Live)</span></div>
              <div className="obs-shortcut-row"><kbd>Ctrl + Z</kbd><span>Undo edit</span></div>
              <div className="obs-shortcut-row"><kbd>Ctrl + Y</kbd><span>Redo edit</span></div>
              <div className="obs-shortcut-row"><kbd>T</kbd><span>Toggle Ticker (Preview) • <kbd>Shift + T</kbd> Live</span></div>
              <div className="obs-shortcut-row"><kbd>N</kbd><span>Toggle Lower-Third (Preview) • <kbd>Shift + N</kbd> Live</span></div>
              <div className="obs-shortcut-row"><kbd>B</kbd><span>Toggle Banner (Preview) • <kbd>Shift + B</kbd> Live</span></div>
              <div className="obs-shortcut-row"><kbd>P</kbd><span>Play Contact (No-Loop) • <kbd>Shift + P</kbd> Pin/Hide</span></div>
              <div className="obs-shortcut-row"><kbd>Shift + Esc</kbd><span>Clear All Program overlays</span></div>
              <div className="obs-shortcut-row"><kbd>M</kbd><span>Toggle Studio Mode (Preview+Program)</span></div>
              <div className="obs-shortcut-row"><kbd>G</kbd><span>Toggle 90%/93% Safe Area Grid</span></div>
              <div className="obs-shortcut-row"><kbd>1 – 6</kbd><span>Switch Right Panel Tabs</span></div>
              <div className="obs-shortcut-row"><kbd>Arrows / Shift+Arrows</kbd><span>Nudge selected source 1px / 10px</span></div>
              <div className="obs-shortcut-row"><kbd>L / H / Alt+Drag</kbd><span>Lock / Toggle Source / Disable Snap</span></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
