import { describe, expect, it } from "vitest";
import { createInitialStudioState } from "../shared/presets";
import { computeMasterLayoutOffsets } from "../shared/timelines";
import {
  compensateTransitionClearance,
  computeCenterPatch,
  computeFitWidthPatch,
  computeMovePatch,
  computeResetTransformPatch,
  computeResizePatch,
  computeSnapMove,
} from "./sceneGeometry";

describe("OBS Stage Scene Geometry", () => {
  it("snaps dragged source center to 1920x1080 stage center unless disabled", () => {
    const startBox = { x: 100, y: 800, w: 400, h: 100 };
    const snapped = computeSnapMove(startBox, 654, -305, [], false);
    expect(snapped.dx).toBe(660);
    expect(snapped.dy).toBe(-310);
    expect(snapped.guides.some((g) => g.axis === "x" && g.pos === 960)).toBe(true);
    expect(snapped.guides.some((g) => g.axis === "y" && g.pos === 540)).toBe(true);

    const unsnapped = computeSnapMove(startBox, 654, -305, [], true);
    expect(unsnapped.dx).toBe(654);
    expect(unsnapped.dy).toBe(-305);
    expect(unsnapped.guides).toHaveLength(0);
  });

  it("scales Lower-Third proportionally from corner handles while pinning opposite corner", () => {
    const state = createInitialStudioState();
    const startBox = { x: 48, y: 938, w: 500, h: 100 };

    const nePatch = computeResizePatch(
      "lowerThird",
      "ne",
      startBox,
      state,
      250,
      -50,
      false
    );
    expect(nePatch.lowerThird?.scale).toBe(1.5);
    expect(nePatch.lowerThird?.offsetX).toBe(0);
    expect(nePatch.lowerThird?.offsetY).toBe(0);

    const swPatch = computeResizePatch(
      "lowerThird",
      "sw",
      startBox,
      state,
      -250,
      50,
      false
    );
    expect(swPatch.lowerThird?.scale).toBe(1.5);
    expect(swPatch.lowerThird?.offsetX).toBe(-250);
    expect(swPatch.lowerThird?.offsetY).toBe(50);
  });

  it("resizes Ticker edges asymmetrically while keeping opposite edge pinned", () => {
    const state = createInitialStudioState();
    const startBox = { x: 28, y: 1002, w: 1864, h: 62 };

    const ePatch = computeResizePatch("ticker", "e", startBox, state, -100, 0, false);
    expect(ePatch.ticker?.horizontalMarginPx).toBe(78);
    expect(ePatch.ticker?.offsetX).toBe(-50);

    const nPatch = computeResizePatch("ticker", "n", startBox, state, 0, -20, false);
    expect(nPatch.ticker?.heightPx).toBe(82);
    expect(nPatch.ticker?.bottomOffsetPx).toBe(16);
  });

  it("centers, fits width, and resets transforms cleanly", () => {
    const state = createInitialStudioState();
    const box = { x: 48, y: 900, w: 500, h: 100 };

    const centerH = computeCenterPatch("lowerThird", box, state, "h");
    expect(centerH.lowerThird?.offsetX).toBe(662);

    const moved = { ...state, ...computeMovePatch("ticker", state, 120, -200) };
    expect(moved.ticker.offsetX).toBe(120);
    expect(moved.ticker.bottomOffsetPx).toBe(216);

    const fitTicker = computeFitWidthPatch("ticker", box, moved);
    expect(fitTicker.ticker?.horizontalMarginPx).toBe(0);
    expect(fitTicker.ticker?.offsetX).toBe(0);

    const resetTicker = computeResetTransformPatch("ticker", moved);
    expect(resetTicker.ticker?.bottomOffsetPx).toBe(16);
    expect(resetTicker.ticker?.heightPx).toBe(62);
    expect(resetTicker.ticker?.scale).toBe(1);
  });

  it("does not push bottom clearance offscreen when Ticker is dragged to top half", () => {
    const offsets = computeMasterLayoutOffsets({
      visible: true,
      heightPx: 62,
      bottomOffsetPx: 900,
      scale: 1,
    });
    expect(offsets.bottomClearancePx).toBe(42);
  });

  it("compensates offsetY when transitioning single layer with differing Ticker clearance", () => {
    const preview = createInitialStudioState();
    preview.ticker.visible = false;
    const programTicker = { ...preview.ticker, visible: true };

    const comp = compensateTransitionClearance(preview, programTicker, "master", false);
    expect(comp.ltOffsetYDelta).toBe(56);
    expect(comp.contactOffsetYDelta).toBe(56);

    preview.contact.position = "top_right";
    const compTop = compensateTransitionClearance(preview, programTicker, "master", false);
    expect(compTop.ltOffsetYDelta).toBe(56);
    expect(compTop.contactOffsetYDelta).toBe(0);
  });
});
