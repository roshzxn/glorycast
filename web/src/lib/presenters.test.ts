import { describe, expect, it } from "vitest";
import { DEFAULT_OBS_STYLE } from "./obsPresets";
import {
  isAuxDisplayActive,
  isMainProjectorActive,
  isObsOverlayActive,
  isStageMonitorActive,
} from "./presenters";
import { DEFAULT_THEME_PRESET } from "./themeDefaults";
import type { LiveSnapshot } from "../types";

function makeSnapshot(modeType: "verse" | "lyrics"): LiveSnapshot {
  return {
    presentation: {
      is_live: true,
      theme_only: false,
      theme: DEFAULT_THEME_PRESET,
      background_url: null,
      is_video_background: false,
      shaded_background: false,
      layer_color: "#000000",
      text1_color: "#ffffff",
      text2_color: "#ffffff",
      enable_transition: true,
      show_date: false,
      show_vv_logo: false,
      show_custom_logo: false,
      logo_line1: "",
      logo_line2: "",
      revision: 1,
      mode:
        modeType === "lyrics"
          ? {
              type: "lyrics",
              song_id: 1,
              title: "Amazing Grace",
              slide_idx: 0,
              total_slides: 2,
              primary: "Amazing grace",
              secondary: null,
              primary_font: "Cabin",
              secondary_font: null,
              copyright: "",
            }
          : {
              type: "verse",
              book: 43,
              chapter: 3,
              verse: 16,
              ref_text: "John 3:16",
              primary: "For God so loved the world",
              secondary: null,
              primary_font: "Cabin",
              secondary_font: null,
              copyright: "",
              primary_rtl: false,
              secondary_rtl: false,
            },
    },
    aux: {
      is_live: true,
      asset_url: "/media/backgrounds/a.jpg",
      kind: "image",
      fit_contain: true,
      paused: false,
      muted: true,
      caption: null,
      revision: 1,
    },
    stage: {
      alert_message: "",
      show_time: false,
      green_screen: false,
      live_chord_title: null,
      live_chord_key: null,
      live_chord_text: null,
      transpose_steps: 0,
    },
    obs: {
      enabled: true,
      verse_enable: true,
      song_enable: true,
      bg_mode: "transparent",
      theme_index: 0,
      show_secondary: true,
      position: "bottom_third",
      obs_ws_enabled: false,
      obs_ws_url: "ws://127.0.0.1:4455",
      obs_ws_password: "",
      scene_on_verse: "",
      scene_on_lyrics: "",
      scene_on_blank: "",
      style: { ...DEFAULT_OBS_STYLE },
    },
    voice: {
      listening: false,
      device_name: null,
      provider: "transcript_only",
      level_rms: 0,
      last_transcript: "",
      candidates: [],
    },
    screens: {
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
    },
  };
}

describe("presenter output gating", () => {
  it("deactivates main projector in song mode by default while keeping Stage and OBS active", () => {
    const songSnap = makeSnapshot("lyrics");
    expect(isMainProjectorActive(songSnap)).toBe(false);
    expect(isStageMonitorActive(songSnap)).toBe(true);
    expect(isObsOverlayActive(songSnap)).toBe(true);
    expect(isAuxDisplayActive(songSnap)).toBe(true);

    const verseSnap = makeSnapshot("verse");
    expect(isMainProjectorActive(verseSnap)).toBe(true);
    expect(isStageMonitorActive(verseSnap)).toBe(true);
    expect(isObsOverlayActive(verseSnap)).toBe(true);
  });

  it("respects enable/disable flags across all presenters", () => {
    const snap = makeSnapshot("lyrics");
    snap.screens!.main_song_enable = true;
    expect(isMainProjectorActive(snap)).toBe(true);

    snap.screens!.main_screen_enable = false;
    expect(isMainProjectorActive(snap)).toBe(false);

    snap.screens!.stage_output_enable = false;
    expect(isStageMonitorActive(snap)).toBe(false);

    snap.obs.enabled = false;
    expect(isObsOverlayActive(snap)).toBe(false);

    snap.screens!.aux_screen_enable = false;
    expect(isAuxDisplayActive(snap)).toBe(false);
  });
});
