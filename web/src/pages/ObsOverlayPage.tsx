import { useEffect, useMemo } from "react";
import { ObsOverlayRenderer } from "../components/ObsOverlayRenderer";
import { parseObsFilterMode, parseObsLinesOverride, resolveObsOverlayParams } from "../lib/obsPresets";
import { isObsOverlayActive } from "../lib/presenters";
import { useLiveSocket } from "../lib/ws";
import type { PresentationState } from "../types";

export function ObsOverlayPage() {
  const { snapshot } = useLiveSocket("obs");
  const search = typeof window !== "undefined" ? window.location.search : "";

  const { queryBg, forceTest, testKind, filterMode, linesOverrideApplied } = useMemo(() => {
    const params = new URLSearchParams(search);
    const bg = params.get("bg")?.trim();
    const t = params.get("test")?.trim().toLowerCase();
    const filter = parseObsFilterMode(search);
    return {
      queryBg: bg === "green_screen" || bg === "transparent" ? bg : null,
      forceTest: t === "1" || t === "true" || t === "song" || t === "verse",
      testKind: t === "song" || (t && filter === "song") ? "song" : "verse",
      filterMode: filter,
      linesOverrideApplied: parseObsLinesOverride(search) !== null,
    };
  }, [search]);

  const showTestSample = Boolean(
    forceTest || (snapshot?.obs?.test_overlay && snapshot?.obs?.enabled !== false)
  );

  const activePresentation: PresentationState | null = useMemo(() => {
    if (!snapshot?.presentation) return null;
    const p = snapshot.presentation;
    const obsEnabledForMode = isObsOverlayActive(snapshot);
    const matchesFilter =
      filterMode === "all" ||
      (filterMode === "verse" && p.mode.type === "verse") ||
      (filterMode === "song" && p.mode.type === "lyrics");

    const isContentLive =
      p.is_live && !p.theme_only && (p.mode.type === "verse" || p.mode.type === "lyrics");

    if (isContentLive) {
      if (!obsEnabledForMode || !matchesFilter) {
        return { ...p, is_live: false, theme_only: true };
      }
      return p;
    }

    if (!showTestSample) {
      return p;
    }

    if (testKind === "song") {
      return {
        ...p,
        is_live: true,
        theme_only: false,
        mode: {
          type: "lyrics",
          song_id: 0,
          title: "GloryCast OBS Song Test",
          slide_idx: 0,
          total_slides: 2,
          primary:
            "துதிகளின் மத்தியில் வாசம் செய்யும்\nதேவா உம்மை ஆராதிக்கிறோம்",
          secondary:
            "You who dwell amidst the praises\nLord we worship and adore You",
          obs_primary:
            "துதிகளின் மத்தியில் வாசம் செய்யும்\nதேவா உம்மை ஆராதிக்கிறோம்",
          obs_secondary:
            "You who dwell amidst the praises",
          obs_sub_index: 0,
          obs_sub_count: 1,
          primary_font: "Baloo Thambi",
          secondary_font: "Baloo Thambi",
          copyright: "GloryCast Worship Overlay Test",
          show_title_header: true,
          show_slide_counter: false,
          stanza_label: "Verse 1",
          is_title_slide: false,
          show_copyright_footer: true,
        },
      };
    }

    return {
      ...p,
      is_live: true,
      theme_only: false,
      mode: {
        type: "verse",
        book: 43,
        chapter: 3,
        verse: 16,
        ref_text: "GloryCast OBS Test · John 3:16",
        primary: "For God so loved the world, that he gave his only begotten Son.",
        secondary:
          "தேவன், தம்முடைய ஒரேபேறான குமாரனை விசுவாசிக்கிறவன் எவனோ அவன் கெட்டுப்போகாமல் நித்தியஜீவனை அடையும்படிக்கு அவரைத் தந்தருளினார்.",
        primary_font: "Baloo Thambi",
        secondary_font: "Baloo Thambi",
        copyright: "GloryCast Broadcast Test",
        primary_rtl: false,
        secondary_rtl: false,
      },
    };
  }, [snapshot?.presentation, showTestSample, testKind, filterMode]);

  const effectiveObs = useMemo(() => {
    if (!snapshot?.obs) return null;
    const modeType =
      activePresentation?.mode.type === "lyrics" || filterMode === "song" ? "lyrics" : "verse";
    return resolveObsOverlayParams(snapshot.obs, search, modeType);
  }, [snapshot?.obs, search, activePresentation?.mode.type, filterMode]);

  const activeBgMode = queryBg ?? effectiveObs?.bg_mode ?? "transparent";

  useEffect(() => {
    const htmlEl = document.documentElement;
    htmlEl.classList.add("obs-page");
    const bg = activeBgMode === "green_screen" ? "#00b140" : "transparent";
    htmlEl.style.background = bg;
    htmlEl.style.backgroundColor = bg;
    document.body.style.background = bg;
    document.body.style.backgroundColor = bg;
    return () => {
      htmlEl.classList.remove("obs-page");
      htmlEl.style.background = "";
      htmlEl.style.backgroundColor = "";
      document.body.style.background = "";
      document.body.style.backgroundColor = "";
    };
  }, [activeBgMode]);

  if (!snapshot || !activePresentation || !effectiveObs) {
    return <div className="w-screen h-screen" style={{ background: "transparent" }} />;
  }

  return (
    <div className="w-screen h-screen overflow-hidden" style={{ background: "transparent" }}>
      <ObsOverlayRenderer
        obs={effectiveObs}
        presentation={activePresentation}
        linesOverrideApplied={linesOverrideApplied}
      />
    </div>
  );
}
