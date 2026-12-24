import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME_STYLE,
  createInitialLowerThirdConfig,
  createInitialTickerConfig,
  resolveEffectiveStyle,
} from "./presets";
import {
  computeContactFrame,
  computeLowerThirdFrame,
  computeMasterLayoutOffsets,
} from "./timelines";
import type { ContactTrigger } from "./types";

describe("computeContactFrame (No-Loop Play-Once Timeline)", () => {
  const trigger: ContactTrigger = {
    triggerId: "tr-1",
    itemId: "c1",
    startedAtMs: 100_000,
    inDurationMs: 1600,
    holdDurationMs: 10_000,
    outDurationMs: 1500,
    action: "play",
  };

  it("stays IDLE before trigger start time or when trigger is null", () => {
    expect(computeContactFrame(null, 100_500).visible).toBe(false);
    expect(computeContactFrame(trigger, 99_900).phase).toBe("IDLE");
  });

  it("progresses through IN -> DISPLAY -> OUT cleanly", () => {
    const fIn = computeContactFrame(trigger, 100_800);
    expect(fIn.visible).toBe(true);
    expect(fIn.phase).toBe("IN");

    const fDisplay = computeContactFrame(trigger, 105_000);
    expect(fDisplay.visible).toBe(true);
    expect(fDisplay.phase).toBe("DISPLAY");
    expect(fDisplay.textReveal).toBe(1);

    const fOut = computeContactFrame(trigger, 112_200);
    expect(fOut.visible).toBe(true);
    expect(fOut.phase).toBe("OUT");
  });

  it("NEVER loops after total duration elapses", () => {
    const totalMs = 1600 + 10_000 + 1500;
    expect(computeContactFrame(trigger, 100_000 + totalMs).visible).toBe(false);
    expect(computeContactFrame(trigger, 100_000 + totalMs + 5_000).visible).toBe(false);
    expect(computeContactFrame(trigger, 100_000 + totalMs + 600_000).phase).toBe("IDLE");
  });

  it("supports smooth early dismissal via force_out", () => {
    const early: ContactTrigger = {
      ...trigger,
      action: "force_out",
      forceOutAtMs: 103_000,
    };
    const outMid = computeContactFrame(early, 103_600);
    expect(outMid.visible).toBe(true);
    expect(outMid.phase).toBe("OUT");

    const outDone = computeContactFrame(early, 104_600);
    expect(outDone.visible).toBe(false);
    expect(outDone.phase).toBe("IDLE");
  });

  it("supports PINNED mode while customizing live", () => {
    const pinned: ContactTrigger = {
      ...trigger,
      action: "pin",
    };
    const f = computeContactFrame(pinned, 100_000 + 60_000);
    expect(f.visible).toBe(true);
    expect(f.phase).toBe("PINNED");
  });

  it("freezes elapsed time & remaining hold in PAUSED state regardless of wall clock", () => {
    const paused: ContactTrigger = {
      ...trigger,
      action: "pause",
      pausedElapsedMs: 4_600,
    };
    const f1 = computeContactFrame(paused, 105_000);
    const f2 = computeContactFrame(paused, 999_000);
    expect(f1.visible).toBe(true);
    expect(f1.phase).toBe("PAUSED");
    expect(f1.elapsedSec).toBeCloseTo(4.6, 2);
    expect(f1.remainingHoldSec).toBeCloseTo(7.0, 2);
    expect(f2).toEqual(f1);

    const expiredPause: ContactTrigger = {
      ...trigger,
      action: "pause",
      pausedElapsedMs: 20_000,
    };
    expect(computeContactFrame(expiredPause, 120_000).visible).toBe(false);
  });
});

describe("computeLowerThirdFrame", () => {
  it("supports manual hold and hide transition", () => {
    const base = createInitialLowerThirdConfig();
    const shown = {
      ...base,
      visible: true,
      trigger: {
        id: "lt-1",
        itemId: "lt1",
        startedAtMs: 50_000,
        action: "show" as const,
        autoHideSec: 0,
      },
    };
    expect(computeLowerThirdFrame(shown, 50_400).phase).toBe("IN");
    expect(computeLowerThirdFrame(shown, 50_400).rawU).toBeGreaterThan(0);
    expect(computeLowerThirdFrame(shown, 50_400).rawU).toBeLessThan(1);
    expect(computeLowerThirdFrame(shown, 90_000).phase).toBe("DISPLAY");
    expect(computeLowerThirdFrame(shown, 90_000).rawU).toBe(1);

    const hidden = {
      ...shown,
      visible: false,
      trigger: {
        id: "lt-2",
        itemId: "lt1",
        startedAtMs: 95_000,
        action: "hide" as const,
        autoHideSec: 0,
      },
    };
    expect(computeLowerThirdFrame(hidden, 95_300).phase).toBe("OUT");
    expect(computeLowerThirdFrame(hidden, 96_000).visible).toBe(false);
  });

  it("supports timed auto-hide without looping", () => {
    const base = createInitialLowerThirdConfig();
    const timed = {
      ...base,
      visible: true,
      trigger: {
        id: "lt-3",
        itemId: "lt1",
        startedAtMs: 10_000,
        action: "show" as const,
        autoHideSec: 5,
      },
    };
    expect(computeLowerThirdFrame(timed, 13_000).phase).toBe("DISPLAY");
    expect(computeLowerThirdFrame(timed, 16_400).phase).toBe("OUT");
    expect(computeLowerThirdFrame(timed, 18_000).visible).toBe(false);
  });
});

describe("computeMasterLayoutOffsets", () => {
  it("lifts bottom overlays above the ticker when ticker is visible", () => {
    const ticker = createInitialTickerConfig();
    const off = computeMasterLayoutOffsets({ ...ticker, visible: false });
    const on = computeMasterLayoutOffsets({
      ...ticker,
      visible: true,
      heightPx: 64,
      bottomOffsetPx: 18,
    });
    expect(off.bottomClearancePx).toBe(42);
    expect(on.bottomClearancePx).toBe(64 + 18 + 20);
    expect(on.bottomClearancePx).toBeGreaterThan(ticker.heightPx + ticker.bottomOffsetPx);
  });
});

describe("resolveEffectiveStyle (Per-Layer Overrides)", () => {
  it("inherits theme colors when useCustomColors is false while allowing layer font & radius override", () => {
    const resolved = resolveEffectiveStyle(DEFAULT_THEME_STYLE, {
      useCustomColors: false,
      fontFamily: "Lato",
      borderRadiusPx: 999,
      bgPrimary: "#111111",
    });
    expect(resolved.bgPrimary).toBe(DEFAULT_THEME_STYLE.bgPrimary);
    expect(resolved.primaryFont).toBe("Lato");
    expect(resolved.borderRadiusPx).toBe(999);
  });

  it("overrides colors, blur, and fonts independently when useCustomColors is true", () => {
    const resolved = resolveEffectiveStyle(DEFAULT_THEME_STYLE, {
      useCustomColors: true,
      bgPrimary: "#052e16",
      accentPrimary: "#10b981",
      backdropBlurPx: 22,
      tamilFontFamily: "Pavanam",
    });
    expect(resolved.bgPrimary).toBe("#052e16");
    expect(resolved.accentPrimary).toBe("#10b981");
    expect(resolved.backdropBlurPx).toBe(22);
    expect(resolved.tamilFont).toBe("Pavanam");
  });
});
