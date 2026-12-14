import { useEffect, useRef } from "react";
import { useLiveSocket } from "../lib/ws";

export function AuxPage() {
  const { snapshot } = useLiveSocket("aux");
  const videoRef = useRef<HTMLVideoElement>(null);
  const aux = snapshot?.aux;

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !aux) return;
    vid.muted = aux.muted;
    if (aux.paused) {
      vid.pause();
    } else {
      vid.play().catch(() => {});
    }
  }, [aux?.paused, aux?.muted, aux?.asset_url, aux?.revision]);

  if (!aux || !aux.is_live || !aux.asset_url) {
    return (
      <div className="w-screen h-screen bg-black flex items-center justify-center text-slate-800 text-xs uppercase tracking-widest">
        AUX Output Ready
      </div>
    );
  }

  return (
    <div className="w-screen h-screen bg-black relative overflow-hidden flex items-center justify-center">
      {aux.kind === "video" ? (
        <video
          ref={videoRef}
          key={aux.asset_url}
          src={aux.asset_url}
          autoPlay={!aux.paused}
          loop
          muted={aux.muted}
          className="w-full h-full"
          style={{ objectFit: aux.fit_contain ? "contain" : "cover" }}
        />
      ) : aux.kind === "audio" ? (
        <div className="text-center space-y-4">
          <audio key={aux.asset_url} src={aux.asset_url} autoPlay controls={!aux.paused} />
          <div className="text-xl text-slate-300 font-medium">{aux.caption || "Audio Playback"}</div>
        </div>
      ) : (
        <img
          src={aux.asset_url}
          alt={aux.caption || "AUX Media"}
          className="w-full h-full"
          style={{ objectFit: aux.fit_contain ? "contain" : "cover" }}
        />
      )}

      {aux.caption && aux.kind !== "audio" && (
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 px-6 py-2.5 rounded-full bg-black/75 border border-white/15 text-white text-xl font-semibold shadow-2xl">
          {aux.caption}
        </div>
      )}
    </div>
  );
}
