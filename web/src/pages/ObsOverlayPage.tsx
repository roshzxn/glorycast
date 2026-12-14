import { useEffect, useMemo } from "react";
import { ObsOverlayRenderer } from "../components/ObsOverlayRenderer";
import { resolveObsOverlayParams } from "../lib/obsPresets";
import { useLiveSocket } from "../lib/ws";

export function ObsOverlayPage() {
  const { snapshot } = useLiveSocket("obs");
  const search = typeof window !== "undefined" ? window.location.search : "";

  const effectiveObs = useMemo(() => {
    if (!snapshot?.obs) return null;
    return resolveObsOverlayParams(snapshot.obs, search);
  }, [snapshot?.obs, search]);

  const queryBg = useMemo(() => {
    const params = new URLSearchParams(search);
    const bg = params.get("bg")?.trim();
    return bg === "green_screen" || bg === "transparent" ? bg : null;
  }, [search]);

  const activeBgMode = queryBg ?? effectiveObs?.bg_mode ?? "transparent";

  useEffect(() => {
    const bg = activeBgMode === "green_screen" ? "#00b140" : "rgba(0,0,0,0)";
    document.documentElement.style.background = bg;
    document.documentElement.style.backgroundColor = bg;
    document.body.style.background = bg;
    document.body.style.backgroundColor = bg;
    return () => {
      document.documentElement.style.background = "";
      document.documentElement.style.backgroundColor = "";
      document.body.style.background = "";
      document.body.style.backgroundColor = "";
    };
  }, [activeBgMode]);

  if (!snapshot || !snapshot.presentation || !effectiveObs) {
    return <div className="w-screen h-screen bg-transparent" />;
  }

  return (
    <div className="w-screen h-screen overflow-hidden" style={{ background: "transparent" }}>
      <ObsOverlayRenderer obs={effectiveObs} presentation={snapshot.presentation} />
    </div>
  );
}
