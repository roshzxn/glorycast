import type { LiveSnapshot } from "../types";

export function isMainProjectorActive(snap: LiveSnapshot): boolean {
  const sc = snap.screens;
  if (sc && sc.main_screen_enable === false) return false;
  const t = snap.presentation.mode.type;
  if (t === "lyrics") {
    return Boolean(sc?.main_song_enable);
  }
  if (t === "verse") {
    return sc?.main_verse_enable ?? true;
  }
  return true;
}

export function isStageMonitorActive(snap: LiveSnapshot): boolean {
  const sc = snap.screens;
  if (sc && sc.stage_output_enable === false) return false;
  const t = snap.presentation.mode.type;
  if (t === "lyrics") {
    return sc?.stage_song_enable ?? true;
  }
  if (t === "verse") {
    return sc?.stage_verse_enable ?? true;
  }
  return true;
}

export function isObsOverlayActive(snap: LiveSnapshot): boolean {
  const obs = snap.obs;
  if (obs.enabled === false) return false;
  const t = snap.presentation.mode.type;
  if (t === "lyrics") {
    return obs.song_enable ?? true;
  }
  if (t === "verse") {
    return obs.verse_enable ?? true;
  }
  return true;
}

export function isAuxDisplayActive(snap: LiveSnapshot): boolean {
  return snap.screens?.aux_screen_enable ?? true;
}
