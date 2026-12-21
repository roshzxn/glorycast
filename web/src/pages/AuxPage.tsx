import { useEffect, useRef } from "react";
import { resolveBackendUrl } from "../lib/backend";
import { isAuxDisplayActive } from "../lib/presenters";
import { useLiveSocket } from "../lib/ws";

export function AuxPage() {
  const { snapshot } = useLiveSocket("aux");
  const videoRef = useRef<HTMLVideoElement>(null);
  const aux = snapshot?.aux;
  const auxAllowed = snapshot ? isAuxDisplayActive(snapshot) : true;

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !aux) return;
    vid.muted = aux.muted || !auxAllowed;
    if (aux.paused || !auxAllowed) {
      vid.pause();
    } else {
      vid.play().catch(() => {});
    }
  }, [aux?.paused, aux?.muted, aux?.asset_url, aux?.revision, auxAllowed]);

  const assetUrl = aux?.asset_url ? resolveBackendUrl(aux.asset_url) : "";

  if (!aux || !auxAllowed || !aux.is_live || !assetUrl) {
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
          key={assetUrl}
          src={assetUrl}
          autoPlay={!aux.paused}
          loop
          muted={aux.muted}
          className="w-full h-full"
          style={{ objectFit: aux.fit_contain ? "contain" : "cover" }}
        />
      ) : aux.kind === "audio" ? (
        <div className="text-center space-y-4">
          <audio key={assetUrl} src={assetUrl} autoPlay controls={!aux.paused} />
          <div className="text-xl text-slate-300 font-medium">{aux.caption || "Audio Playback"}</div>
        </div>
      ) : (
        <img
          src={assetUrl}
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
