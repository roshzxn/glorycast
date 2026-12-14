import { useEffect, useMemo } from "react";
import { ObsOverlayRenderer } from "../components/ObsOverlayRenderer";
import { resolveObsOverlayParams } from "../lib/obsPresets";
import { useLiveSocket } from "../lib/ws";
import type { PresentationState } from "../types";

export function ObsOverlayPage() {
  const { snapshot } = useLiveSocket("obs");
  const search = typeof window !== "undefined" ? window.location.search : "";

  const effectiveObs = useMemo(() => {
    if (!snapshot?.obs) return null;
    return resolveObsOverlayParams(snapshot.obs, search);
  }, [snapshot?.obs, search]);

  const { queryBg, forceTest } = useMemo(() => {
    const params = new URLSearchParams(search);
    const bg = params.get("bg")?.trim();
    const t = params.get("test")?.trim();
    return {
      queryBg: bg === "green_screen" || bg === "transparent" ? bg : null,
      forceTest: t === "1" || t === "true",
    };
  }, [search]);

  const activeBgMode = queryBg ?? effectiveObs?.bg_mode ?? "transparent";
  const showTestSample = Boolean(forceTest || effectiveObs?.test_overlay);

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

  const activePresentation: PresentationState | null = useMemo(() => {
    if (!snapshot?.presentation) return null;
    const p = snapshot.presentation;
    const isContentLive =
      p.is_live && !p.theme_only && (p.mode.type === "verse" || p.mode.type === "lyrics");
    if (isContentLive || !showTestSample) {
      return p;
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
  }, [snapshot?.presentation, showTestSample]);

  if (!snapshot || !activePresentation || !effectiveObs) {
    return <div className="w-screen h-screen" style={{ background: "transparent" }} />;
  }

  return (
    <div className="w-screen h-screen overflow-hidden" style={{ background: "transparent" }}>
      <ObsOverlayRenderer obs={effectiveObs} presentation={activePresentation} />
    </div>
  );
}
