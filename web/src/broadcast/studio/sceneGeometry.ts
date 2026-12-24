import { createInitialBannerConfig } from "../shared/presets";
import type {
  BannerConfig,
  ContactConfig,
  LowerThirdConfig,
  OverlaySourceId,
  StudioState,
  TickerConfig,
} from "../shared/types";
import { computeMasterLayoutOffsets } from "../shared/timelines";

export const STAGE_W = 1920;
export const STAGE_H = 1080;

export interface StageBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type HandleKind = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export interface SnapGuide {
  axis: "x" | "y";
  pos: number;
  kind: "center" | "safe" | "edge" | "source";
}

export function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const SNAP_THRESHOLD_PX = 10;

export function computeSnapMove(
  startBox: StageBox,
  rawDx: number,
  rawDy: number,
  otherBoxes: StageBox[],
  disableSnap = false
): { dx: number; dy: number; guides: SnapGuide[] } {
  if (disableSnap) {
    return { dx: rawDx, dy: rawDy, guides: [] };
  }

  const rawX = startBox.x + rawDx;
  const rawY = startBox.y + rawDy;

  const xTargets: { pos: number; kind: SnapGuide["kind"] }[] = [
    { pos: STAGE_W / 2, kind: "center" },
    { pos: 0, kind: "edge" },
    { pos: STAGE_W, kind: "edge" },
    { pos: 67, kind: "safe" }, // 93% action safe left
    { pos: STAGE_W - 67, kind: "safe" },
    { pos: 96, kind: "safe" }, // 90% title safe left
    { pos: STAGE_W - 96, kind: "safe" },
  ];
  const yTargets: { pos: number; kind: SnapGuide["kind"] }[] = [
    { pos: STAGE_H / 2, kind: "center" },
    { pos: 0, kind: "edge" },
    { pos: STAGE_H, kind: "edge" },
    { pos: 38, kind: "safe" }, // 93% action safe top
    { pos: STAGE_H - 38, kind: "safe" },
    { pos: 54, kind: "safe" }, // 90% title safe top
    { pos: STAGE_H - 54, kind: "safe" },
  ];

  for (const ob of otherBoxes) {
    xTargets.push(
      { pos: ob.x, kind: "source" },
      { pos: ob.x + ob.w / 2, kind: "source" },
      { pos: ob.x + ob.w, kind: "source" }
    );
    yTargets.push(
      { pos: ob.y, kind: "source" },
      { pos: ob.y + ob.h / 2, kind: "source" },
      { pos: ob.y + ob.h, kind: "source" }
    );
  }

  const xEdges = [rawX, rawX + startBox.w / 2, rawX + startBox.w];
  let bestXDist = SNAP_THRESHOLD_PX + 1;
  let snappedDx = rawDx;
  let bestXGuide: SnapGuide | null = null;

  for (const edgeVal of xEdges) {
    for (const target of xTargets) {
      const diff = target.pos - edgeVal;
      const absDiff = Math.abs(diff);
      if (absDiff < bestXDist) {
        bestXDist = absDiff;
        snappedDx = rawDx + diff;
        bestXGuide = { axis: "x", pos: target.pos, kind: target.kind };
      }
    }
  }

  const yEdges = [rawY, rawY + startBox.h / 2, rawY + startBox.h];
  let bestYDist = SNAP_THRESHOLD_PX + 1;
  let snappedDy = rawDy;
  let bestYGuide: SnapGuide | null = null;

  for (const edgeVal of yEdges) {
    for (const target of yTargets) {
      const diff = target.pos - edgeVal;
      const absDiff = Math.abs(diff);
      if (absDiff < bestYDist) {
        bestYDist = absDiff;
        snappedDy = rawDy + diff;
        bestYGuide = { axis: "y", pos: target.pos, kind: target.kind };
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (bestXGuide) guides.push(bestXGuide);
  if (bestYGuide) guides.push(bestYGuide);

  return {
    dx: Math.round(snappedDx),
    dy: Math.round(snappedDy),
    guides,
  };
}

export function getTransformOriginAnchor(
  sourceId: OverlaySourceId,
  state: StudioState
): { ax: number; ay: number } {
  if (sourceId === "ticker" || sourceId === "banner") {
    return { ax: 0.5, ay: 1 };
  }
  if (sourceId === "lowerThird") {
    const pos = state.lowerThird.position;
    const ax = pos === "bottom_left" ? 0 : pos === "bottom_right" ? 1 : 0.5;
    return { ax, ay: 1 };
  }
  const pos = state.contact.position;
  const ax = pos.endsWith("_left") ? 0 : pos.endsWith("_right") ? 1 : 0.5;
  const ay = pos.startsWith("top_") ? 0 : 1;
  return { ax, ay };
}

export function computeMovePatch(
  sourceId: OverlaySourceId,
  startState: StudioState,
  dx: number,
  dy: number
): Partial<StudioState> {
  if (sourceId === "ticker") {
    const t = startState.ticker;
    return {
      ticker: {
        ...t,
        offsetX: Math.round(clampNum((t.offsetX ?? 0) + dx, -1920, 1920)),
        bottomOffsetPx: Math.round(clampNum(t.bottomOffsetPx - dy, -40, 1020)),
      },
    };
  }
  if (sourceId === "banner") {
    const b = startState.banner ?? createInitialBannerConfig();
    return {
      banner: {
        ...b,
        offsetX: Math.round(clampNum((b.offsetX ?? 0) + dx, -1920, 1920)),
        bottomOffsetPx: Math.round(clampNum(b.bottomOffsetPx - dy, -100, 1000)),
      },
    };
  }
  if (sourceId === "lowerThird") {
    const lt = startState.lowerThird;
    return {
      lowerThird: {
        ...lt,
        offsetX: Math.round(clampNum(lt.offsetX + dx, -1920, 1920)),
        offsetY: Math.round(clampNum(lt.offsetY + dy, -1080, 1080)),
      },
    };
  }
  const c = startState.contact;
  return {
    contact: {
      ...c,
      offsetX: Math.round(clampNum(c.offsetX + dx, -1920, 1920)),
      offsetY: Math.round(clampNum(c.offsetY + dy, -1080, 1080)),
    },
  };
}

function getPinnedOppositeFraction(handle: HandleKind): { px: number; py: number } {
  const px = handle.includes("w") ? 1 : handle.includes("e") ? 0 : 0.5;
  const py = handle.includes("n") ? 1 : handle.includes("s") ? 0 : 0.5;
  return { px, py };
}

export function computeProportionalResizePatch(
  sourceId: OverlaySourceId,
  handle: HandleKind,
  startBox: StageBox,
  startState: StudioState,
  dx: number,
  dy: number
): Partial<StudioState> {
  const { px, py } = getPinnedOppositeFraction(handle);
  const { ax, ay } = getTransformOriginAnchor(sourceId, startState);

  const startScale =
    sourceId === "ticker"
      ? (startState.ticker.scale ?? 1)
      : sourceId === "banner"
        ? (startState.banner?.scale ?? 1)
        : sourceId === "lowerThird"
          ? startState.lowerThird.scale
          : startState.contact.scale;

  // Compute signed width/height ratio from dragged edge relative to pinned opposite edge
  let ratioX = 1;
  if (handle.includes("e")) ratioX = (startBox.w + dx) / Math.max(40, startBox.w);
  else if (handle.includes("w")) ratioX = (startBox.w - dx) / Math.max(40, startBox.w);

  let ratioY = 1;
  if (handle.includes("s")) ratioY = (startBox.h + dy) / Math.max(24, startBox.h);
  else if (handle.includes("n")) ratioY = (startBox.h - dy) / Math.max(24, startBox.h);

  const rawRatio =
    handle === "n" || handle === "s"
      ? ratioY
      : handle === "e" || handle === "w"
        ? ratioX
        : Math.max(ratioX, ratioY);

  const nextScale = Number(clampNum(startScale * Math.max(0.2, rawRatio), 0.25, 2.5).toFixed(3));
  const actualRatio = nextScale / startScale;
  const dw = startBox.w * (actualRatio - 1);
  const dh = startBox.h * (actualRatio - 1);

  const compDx = (ax - px) * dw;
  const compDy = (ay - py) * dh;

  if (sourceId === "ticker") {
    const t = startState.ticker;
    return {
      ticker: {
        ...t,
        scale: nextScale,
        offsetX: Math.round(clampNum((t.offsetX ?? 0) + compDx, -1920, 1920)),
        bottomOffsetPx: Math.round(clampNum(t.bottomOffsetPx - compDy, -40, 1020)),
      },
    };
  }
  if (sourceId === "banner") {
    const b = startState.banner ?? createInitialBannerConfig();
    return {
      banner: {
        ...b,
        scale: nextScale,
        offsetX: Math.round(clampNum((b.offsetX ?? 0) + compDx, -1920, 1920)),
        bottomOffsetPx: Math.round(clampNum(b.bottomOffsetPx - compDy, -100, 1000)),
      },
    };
  }
  if (sourceId === "lowerThird") {
    const lt = startState.lowerThird;
    return {
      lowerThird: {
        ...lt,
        scale: nextScale,
        offsetX: Math.round(clampNum(lt.offsetX + compDx, -1920, 1920)),
        offsetY: Math.round(clampNum(lt.offsetY + compDy, -1080, 1080)),
      },
    };
  }
  const c = startState.contact;
  return {
    contact: {
      ...c,
      scale: nextScale,
      offsetX: Math.round(clampNum(c.offsetX + compDx, -1920, 1920)),
      offsetY: Math.round(clampNum(c.offsetY + compDy, -1080, 1080)),
    },
  };
}

export function computeResizePatch(
  sourceId: OverlaySourceId,
  handle: HandleKind,
  startBox: StageBox,
  startState: StudioState,
  dx: number,
  dy: number,
  shiftKey: boolean
): Partial<StudioState> {
  const isCorner = handle === "nw" || handle === "ne" || handle === "sw" || handle === "se";
  if (isCorner || shiftKey) {
    return computeProportionalResizePatch(sourceId, handle, startBox, startState, dx, dy);
  }

  // Edge handles without Shift:
  // - Ticker: N/S adjusts heightPx, E/W adjusts horizontalMarginPx + offsetX keeping opposite edge pinned
  if (sourceId === "ticker") {
    const t: TickerConfig = startState.ticker;
    const sc = t.scale ?? 1;
    if (handle === "n" || handle === "s") {
      const rawDh = (handle === "n" ? -dy : dy) / sc;
      const nextH = Math.round(clampNum(t.heightPx + rawDh, 34, 180));
      const actualDh = (nextH - t.heightPx) * sc;
      return {
        ticker: {
          ...t,
          heightPx: nextH,
          bottomOffsetPx:
            handle === "s"
              ? Math.round(clampNum(t.bottomOffsetPx - actualDh, -40, 1020))
              : t.bottomOffsetPx,
        },
      };
    }
    // E or W edge
    const signedDx = handle === "e" ? dx : -dx;
    const nextMargin = Math.round(clampNum(t.horizontalMarginPx - signedDx / (2 * sc), 0, 760));
    const actualWidthDelta = (t.horizontalMarginPx - nextMargin) * 2 * sc;
    const offsetShift = handle === "e" ? actualWidthDelta / 2 : -actualWidthDelta / 2;
    return {
      ticker: {
        ...t,
        horizontalMarginPx: nextMargin,
        offsetX: Math.round(clampNum((t.offsetX ?? 0) + offsetShift, -1920, 1920)),
      },
    };
  }

  if (sourceId === "banner") {
    const b: BannerConfig = startState.banner ?? createInitialBannerConfig();
    const sc = b.scale ?? 1;
    if (handle === "n" || handle === "s") {
      const rawDh = (handle === "n" ? -dy : dy) / sc;
      const nextH = Math.round(clampNum(b.heightPx + rawDh, 80, 460));
      const actualDh = (nextH - b.heightPx) * sc;
      return {
        banner: {
          ...b,
          heightPx: nextH,
          bottomOffsetPx:
            handle === "s"
              ? Math.round(clampNum(b.bottomOffsetPx - actualDh, -100, 1000))
              : b.bottomOffsetPx,
        },
      };
    }
    const signedDx = handle === "e" ? dx : -dx;
    const nextMargin = Math.round(clampNum(b.horizontalMarginPx - signedDx / (2 * sc), 0, 640));
    const actualWidthDelta = (b.horizontalMarginPx - nextMargin) * 2 * sc;
    const offsetShift = handle === "e" ? actualWidthDelta / 2 : -actualWidthDelta / 2;
    return {
      banner: {
        ...b,
        horizontalMarginPx: nextMargin,
        offsetX: Math.round(clampNum((b.offsetX ?? 0) + offsetShift, -1920, 1920)),
      },
    };
  }

  // LowerThird & Contact edge handles adjust card paddingX / paddingY cleanly
  if (sourceId === "lowerThird") {
    const lt: LowerThirdConfig = startState.lowerThird;
    const sc = lt.scale || 1;
    if (handle === "e" || handle === "w") {
      const signedDx = handle === "e" ? dx : -dx;
      const deltaPad = signedDx / (2 * sc);
      const nextPadX = Math.round(clampNum((lt.paddingX ?? 28) + deltaPad, 8, 160));
      const actualDw = (nextPadX - (lt.paddingX ?? 28)) * 2 * sc;
      let shiftX = 0;
      if (lt.position === "bottom_left" && handle === "w") shiftX = -actualDw;
      else if (lt.position === "bottom_right" && handle === "e") shiftX = actualDw;
      else if (lt.position === "bottom_center") {
        shiftX = handle === "e" ? actualDw / 2 : -actualDw / 2;
      }
      return {
        lowerThird: {
          ...lt,
          paddingX: nextPadX,
          offsetX: Math.round(clampNum(lt.offsetX + shiftX, -1920, 1920)),
        },
      };
    }
    const signedDy = handle === "n" ? -dy : dy;
    const deltaPad = signedDy / (2 * sc);
    const nextPadY = Math.round(clampNum((lt.paddingY ?? 14) + deltaPad, 4, 72));
    const actualDh = (nextPadY - (lt.paddingY ?? 14)) * 2 * sc;
    return {
      lowerThird: {
        ...lt,
        paddingY: nextPadY,
        offsetY:
          handle === "s"
            ? Math.round(clampNum(lt.offsetY + actualDh, -1080, 1080))
            : lt.offsetY,
      },
    };
  }

  // Contact edge handles
  const c: ContactConfig = startState.contact;
  const sc = c.scale || 1;
  if (handle === "e" || handle === "w") {
    const signedDx = handle === "e" ? dx : -dx;
    const deltaPad = signedDx / (2 * sc);
    const nextPadX = Math.round(clampNum((c.style.paddingX ?? 28) + deltaPad, 8, 160));
    const actualDw = (nextPadX - (c.style.paddingX ?? 28)) * 2 * sc;
    let shiftX = 0;
    if (c.position.endsWith("_left") && handle === "w") shiftX = -actualDw;
    else if (c.position.endsWith("_right") && handle === "e") shiftX = actualDw;
    else if (c.position.endsWith("_center")) {
      shiftX = handle === "e" ? actualDw / 2 : -actualDw / 2;
    }
    return {
      contact: {
        ...c,
        offsetX: Math.round(clampNum(c.offsetX + shiftX, -1920, 1920)),
        style: {
          ...c.style,
          paddingX: nextPadX,
        },
      },
    };
  }
  const signedDy = handle === "n" ? -dy : dy;
  const deltaPad = signedDy / (2 * sc);
  const nextPadY = Math.round(clampNum((c.style.paddingY ?? 14) + deltaPad, 4, 72));
  const actualDh = (nextPadY - (c.style.paddingY ?? 14)) * 2 * sc;
  const isTop = c.position.startsWith("top_");
  let shiftY = 0;
  if (isTop && handle === "n") shiftY = -actualDh;
  else if (!isTop && handle === "s") shiftY = actualDh;
  return {
    contact: {
      ...c,
      offsetY: Math.round(clampNum(c.offsetY + shiftY, -1080, 1080)),
      style: {
        ...c.style,
        paddingY: nextPadY,
      },
    },
  };
}

export function computeCenterPatch(
  sourceId: OverlaySourceId,
  box: StageBox,
  state: StudioState,
  axis: "h" | "v"
): Partial<StudioState> {
  const dx = axis === "h" ? STAGE_W / 2 - (box.x + box.w / 2) : 0;
  const dy = axis === "v" ? STAGE_H / 2 - (box.y + box.h / 2) : 0;
  return computeMovePatch(sourceId, state, dx, dy);
}

export function computeResetTransformPatch(
  sourceId: OverlaySourceId,
  state: StudioState
): Partial<StudioState> {
  if (sourceId === "ticker") {
    return {
      ticker: {
        ...state.ticker,
        heightPx: 62,
        bottomOffsetPx: 16,
        horizontalMarginPx: 28,
        offsetX: 0,
        scale: 1,
      },
    };
  }
  if (sourceId === "banner") {
    const b = state.banner ?? createInitialBannerConfig();
    return {
      banner: {
        ...b,
        heightPx: 210,
        bottomOffsetPx: 185,
        horizontalMarginPx: 0,
        offsetX: 0,
        offsetY: 0,
        scale: 1,
      },
    };
  }
  if (sourceId === "lowerThird") {
    return {
      lowerThird: {
        ...state.lowerThird,
        paddingX: 28,
        paddingY: 14,
        offsetX: 0,
        offsetY: 0,
        scale: 1,
      },
    };
  }
  return {
    contact: {
      ...state.contact,
      offsetX: 0,
      offsetY: 0,
      scale: 1,
      style: {
        ...state.contact.style,
        paddingX: 28,
        paddingY: 14,
      },
    },
  };
}

export function computeFitWidthPatch(
  sourceId: OverlaySourceId,
  box: StageBox,
  state: StudioState
): Partial<StudioState> {
  if (sourceId === "ticker") {
    return {
      ticker: {
        ...state.ticker,
        horizontalMarginPx: 0,
        offsetX: 0,
        scale: 1,
      },
    };
  }
  if (sourceId === "banner") {
    const b = state.banner ?? createInitialBannerConfig();
    return {
      banner: {
        ...b,
        horizontalMarginPx: 0,
        offsetX: 0,
        scale: 1,
      },
    };
  }
  const targetW = STAGE_W - 192; // 90% safe width (1728px)
  const currentScale =
    sourceId === "lowerThird" ? state.lowerThird.scale : state.contact.scale;
  const unscaledW = Math.max(40, box.w / Math.max(0.1, currentScale));
  const nextScale = Number(clampNum(targetW / unscaledW, 0.25, 2.5).toFixed(3));
  return sourceId === "lowerThird"
    ? {
        lowerThird: {
          ...state.lowerThird,
          scale: nextScale,
          offsetX: 0,
        },
      }
    : {
        contact: {
          ...state.contact,
          scale: nextScale,
          offsetX: 0,
        },
      };
}

/**
 * Keeps Lower-Third and bottom-anchored Contact at the exact same screen Y
 * when transitioning from Preview (which may have Ticker OFF or layerMode != "master")
 * to Program (which always renders "master" with Program's Ticker clearance).
 */
export function compensateTransitionClearance(
  previewState: StudioState,
  programTicker: TickerConfig,
  previewLayerMode: "master" | "ticker" | "lower-third" | "contact" | "banner",
  targetTickerWillBeUsed: boolean
): { ltOffsetYDelta: number; contactOffsetYDelta: number } {
  const previewClearance =
    previewLayerMode === "master"
      ? computeMasterLayoutOffsets(previewState.ticker).bottomClearancePx
      : 42;
  const targetClearance = computeMasterLayoutOffsets(
    targetTickerWillBeUsed ? previewState.ticker : programTicker
  ).bottomClearancePx;
  const delta = Math.round(targetClearance - previewClearance);
  const contactIsTop = previewState.contact.position.startsWith("top_");
  return {
    ltOffsetYDelta: delta,
    contactOffsetYDelta: contactIsTop ? 0 : delta,
  };
}
