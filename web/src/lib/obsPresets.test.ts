import { describe, expect, it } from "vitest";
import {
  CURATED_OBS_PRESETS,
  DEFAULT_OBS_STYLE,
  DEFAULT_SONG_OBS_STYLE,
  applyObsPreset,
  applyObsPresetToProfile,
  buildObsSceneUrl,
  buildObsSongDisplayLines,
  findObsPreset,
  hexToRgba,
  normalizeObsStyle,
  parseObsFilterMode,
  parseObsLinesOverride,
  resolveObsOverlayParams,
} from "./obsPresets";
import type { ObsPreset, ObsSettings } from "../types";

function makeBaseObs(overrides?: Partial<ObsSettings>): ObsSettings {
  return {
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
    custom_presets: [],
    ...overrides,
  };
}

describe("obsPresets", () => {
  it("contains all 11 curated broadcast presets with unique IDs and valid styles", () => {
    expect(CURATED_OBS_PRESETS).toHaveLength(11);
    const ids = new Set(CURATED_OBS_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(11);

    const worshipBar = findObsPreset("worship_2line_bar");
    expect(worshipBar?.style.variant).toBe("glass_card");
    expect(worshipBar?.style.show_header_badge).toBe(false);
    expect(worshipBar?.style.show_copyright).toBe(false);

    const variants = new Set(CURATED_OBS_PRESETS.map((p) => p.style.variant));
    expect(variants).toEqual(
      new Set([
        "accent_bar",
        "glass_card",
        "gradient_banner",
        "split_badge",
        "floating_outline",
        "broadcast_ticker",
      ])
    );

    const corner = findObsPreset("compact_corner");
    expect(corner?.position).toBe("bottom_left");
    expect(corner?.style.max_width_pct).toBe(56);

    const cinema = findObsPreset("cinema_outline");
    expect(cinema?.style.bg_opacity).toBe(0);
    expect(cinema?.style.text_outline_px).toBeGreaterThan(0);

    const takeover = findObsPreset("full_takeover");
    expect(takeover?.position).toBe("full_overlay");
  });

  it("normalizes partial/out-of-range styles safely", () => {
    const normalized = normalizeObsStyle({
      max_width_pct: 180,
      edge_margin_px: 2,
      bg_opacity: -0.5,
      backdrop_blur_px: 99,
    });
    expect(normalized.preset_id).toBe(DEFAULT_OBS_STYLE.preset_id);
    expect(normalized.max_width_pct).toBe(100);
    expect(normalized.edge_margin_px).toBe(12);
    expect(normalized.bg_opacity).toBe(0);
    expect(normalized.backdrop_blur_px).toBe(40);
    expect(hexToRgba("#38bdf8", 0.5)).toBe("rgba(56, 189, 248, 0.5)");
  });

  it("resolves URL query overrides (?preset=, ?bg=, ?pos=) including custom presets", () => {
    const customPreset: ObsPreset = {
      id: "youth_neon",
      name: "Youth Neon",
      description: "Custom preset",
      position: "top_left",
      style: normalizeObsStyle({
        preset_id: "youth_neon",
        variant: "split_badge",
        accent_color: "#f43f5e",
        max_width_pct: 64,
      }),
    };
    const obs = makeBaseObs({ custom_presets: [customPreset] });

    const resolvedBuiltIn = resolveObsOverlayParams(obs, "?preset=frosted_glass&bg=green_screen");
    expect(resolvedBuiltIn.bg_mode).toBe("green_screen");
    expect(resolvedBuiltIn.style?.variant).toBe("glass_card");
    expect(resolvedBuiltIn.style?.backdrop_blur_px).toBe(18);
    expect(resolvedBuiltIn.position).toBe("bottom_third");

    const resolvedCustomWithPos = resolveObsOverlayParams(obs, "?preset=youth_neon&pos=top_right");
    expect(resolvedCustomWithPos.style?.preset_id).toBe("youth_neon");
    expect(resolvedCustomWithPos.style?.accent_color).toBe("#f43f5e");
    expect(resolvedCustomWithPos.position).toBe("top_right");

    const invalidIgnored = resolveObsOverlayParams(obs, "?preset=missing&bg=blue&pos=nowhere");
    expect(invalidIgnored.bg_mode).toBe("transparent");
    expect(invalidIgnored.position).toBe("bottom_third");
    expect(invalidIgnored.style?.preset_id).toBe("sapphire_accent");

    for (const pos of [
      "bottom_third",
      "bottom_left",
      "bottom_right",
      "top_third",
      "top_left",
      "top_right",
      "full_overlay",
    ] as const) {
      expect(resolveObsOverlayParams(obs, `?pos=${pos}`).position).toBe(pos);
    }
  });

  it("normalizes invalid enum fields safely and prioritizes custom preset overrides", () => {
    const normalized = normalizeObsStyle({
      variant: "unknown_variant" as never,
      animation: "spin" as never,
      text_align: "justify" as never,
    });
    expect(normalized.variant).toBe(DEFAULT_OBS_STYLE.variant);
    expect(normalized.animation).toBe(DEFAULT_OBS_STYLE.animation);
    expect(normalized.text_align).toBe(DEFAULT_OBS_STYLE.text_align);

    const overridePreset: ObsPreset = {
      id: "sapphire_accent",
      name: "Custom Sapphire",
      description: "Custom override",
      position: "top_left",
      style: normalizeObsStyle({ preset_id: "sapphire_accent", accent_color: "#22c55e" }),
    };
    const found = findObsPreset("sapphire_accent", [overridePreset]);
    expect(found?.name).toBe("Custom Sapphire");
    expect(found?.style.accent_color).toBe("#22c55e");
  });

  it("applies preset and builds scene URLs cleanly", () => {
    const obs = makeBaseObs();
    const royal = findObsPreset("royal_gold")!;
    const updated = applyObsPreset(obs, royal);
    expect(updated.style?.variant).toBe("gradient_banner");
    expect(updated.style?.accent_color).toBe("#fbbf24");

    expect(buildObsSceneUrl("http://192.168.1.10:50010/obs")).toBe("http://192.168.1.10:50010/obs");
    expect(
      buildObsSceneUrl("http://192.168.1.10:50010/obs", {
        presetId: "full_takeover",
        bg: "transparent",
        pos: "full_overlay",
      })
    ).toBe("http://192.168.1.10:50010/obs?preset=full_takeover&bg=transparent&pos=full_overlay");
  });

  it("resolves independent Song vs Verse OBS profiles and ?only= filters", () => {
    const obs = makeBaseObs({
      position: "bottom_left",
      show_secondary: true,
      song_separate: true,
      song_position: "top_third",
      song_show_secondary: false,
      song_style: { ...DEFAULT_SONG_OBS_STYLE, preset_id: "cinema_outline" },
    });

    const verseRes = resolveObsOverlayParams(obs, "", "verse");
    expect(verseRes.position).toBe("bottom_left");
    expect(verseRes.show_secondary).toBe(true);
    expect(verseRes.style?.preset_id).toBe("sapphire_accent");

    const songRes = resolveObsOverlayParams(obs, "", "lyrics");
    expect(songRes.position).toBe("top_third");
    expect(songRes.show_secondary).toBe(false);
    expect(songRes.style?.preset_id).toBe("cinema_outline");
    expect(songRes.style?.show_header_badge).toBe(false);

    const linkedObs = makeBaseObs({ ...obs, song_separate: false });
    const linkedSong = resolveObsOverlayParams(linkedObs, "", "lyrics");
    expect(linkedSong.position).toBe("bottom_left");
    expect(linkedSong.style?.preset_id).toBe("sapphire_accent");

    const emerald = findObsPreset("emerald_ribbon")!;
    const updatedSong = applyObsPresetToProfile(obs, emerald, "song");
    expect(updatedSong.song_style?.preset_id).toBe("emerald_ribbon");
    expect(updatedSong.style?.preset_id).toBe("sapphire_accent");

    expect(parseObsFilterMode("?only=song")).toBe("song");
    expect(parseObsFilterMode("?only=verse")).toBe("verse");
    expect(parseObsFilterMode("")).toBe("all");
    expect(buildObsSceneUrl("http://127.0.0.1:50010/obs", { only: "song" })).toBe(
      "http://127.0.0.1:50010/obs?only=song"
    );
    expect(parseObsLinesOverride("?only=song&lines=1")).toBe(1);
    expect(resolveObsOverlayParams(obs, "?lines=1", "lyrics").song_max_lines).toBe(1);
  });

  it("caps song display lines strictly to song_max_lines and handles bilingual/title modes", () => {
    const twoPrimary = buildObsSongDisplayLines({
      primary: "[Chorus]\nLine 1\nLine 2\nLine 3\nLine 4",
      secondary: "Sec 1\nSec 2",
      obsPrimary: "Line 3\nLine 4",
      obsSecondary: "Sec 2",
      title: "Worship",
      songMaxLines: 2,
      showSecondary: false,
    });
    expect(twoPrimary.strictLineCap).toBe(true);
    expect(twoPrimary.primaryLines).toEqual(["Line 3", "Line 4"]);
    expect(twoPrimary.secondaryLines).toEqual([]);

    const bilingualTwo = buildObsSongDisplayLines({
      primary: "Line 1\nLine 2",
      secondary: "Trans 1\nTrans 2",
      title: "Worship",
      songMaxLines: 2,
      showSecondary: true,
    });
    expect(bilingualTwo.primaryLines).toEqual(["Line 1"]);
    expect(bilingualTwo.secondaryLines).toEqual(["Trans 1"]);

    const urlOverridden = buildObsSongDisplayLines({
      primary: "[Verse 1]\nFirst\nSecond\nThird",
      obsPrimary: "First\nSecond",
      title: "Worship",
      songMaxLines: 1,
      showSecondary: false,
      linesOverrideApplied: true,
    });
    expect(urlOverridden.primaryLines).toEqual(["First"]);

    const titleOnly = buildObsSongDisplayLines({
      primary: "Amazing Grace",
      secondary: "அதிசய கிருபை",
      title: "Amazing Grace",
      isTitleSlide: true,
      songMaxLines: 2,
      showSecondary: false,
    });
    expect(titleOnly.primaryLines).toEqual(["Amazing Grace"]);
    expect(titleOnly.secondaryLines).toEqual([]);
  });
});
