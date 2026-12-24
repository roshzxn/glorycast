import type {
  ContactTrigger,
  LowerThirdConfig,
  TickerConfig,
} from "./types.js";

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - (1 - x) ** 3;
}

export function easeOutQuint(t: number): number {
  const x = clamp01(t);
  return 1 - (1 - x) ** 5;
}

export function easeInCubic(t: number): number {
  const x = clamp01(t);
  return x ** 3;
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
}

export function easeOutBackSubtle(t: number): number {
  const x = clamp01(t);
  const c1 = 0.85;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
}

export type ContactPhase = "IDLE" | "IN" | "DISPLAY" | "OUT" | "PAUSED" | "PINNED";

export interface ContactFrameState {
  visible: boolean;
  phase: ContactPhase;
  elapsedSec: number;
  totalSec: number;
  remainingHoldSec: number;
  spineOpacity: number;
  spineScaleY: number;
  cardOpacity: number;
  cardX: number;
  cardY: number;
  cardReveal: number;
  iconOpacity: number;
  iconX: number;
  iconScale: number;
  iconRotate: number;
  dividerOpacity: number;
  dividerScaleY: number;
  textOpacity: number;
  textX: number;
  textReveal: number;
  scanBeamOpacity: number;
  sheenProgress: number;
  shimmerProgress: number;
  glow: number;
  pulse: number;
  wavePhase: number;
}

const IDLE_CONTACT_FRAME: ContactFrameState = {
  visible: false,
  phase: "IDLE",
  elapsedSec: 0,
  totalSec: 0,
  remainingHoldSec: 0,
  spineOpacity: 0,
  spineScaleY: 0,
  cardOpacity: 0,
  cardX: 0,
  cardY: 0,
  cardReveal: 0,
  iconOpacity: 0,
  iconX: 0,
  iconScale: 0.8,
  iconRotate: 0,
  dividerOpacity: 0,
  dividerScaleY: 0,
  textOpacity: 0,
  textX: 0,
  textReveal: 0,
  scanBeamOpacity: 0,
  sheenProgress: 0,
  shimmerProgress: -1,
  glow: 0,
  pulse: 0,
  wavePhase: 0,
};

/**
 * Deterministic NO-LOOP play-once timeline for the Contact No. overlay.
 * Once elapsed time reaches (inDurationMs + holdDurationMs + outDurationMs),
 * it cleanly settles to IDLE (visible: false) and NEVER loops.
 */
export function computeContactFrame(
  trigger: ContactTrigger | null,
  nowMs: number
): ContactFrameState {
  if (!trigger) return IDLE_CONTACT_FRAME;

  const inSec = Math.max(0.3, trigger.inDurationMs / 1000);
  const holdSec = Math.max(0.5, trigger.holdDurationMs / 1000);
  const outSec = Math.max(0.3, trigger.outDurationMs / 1000);
  const totalSec = inSec + holdSec + outSec;

  const elapsedMs = nowMs - trigger.startedAtMs;
  if (elapsedMs < 0) return IDLE_CONTACT_FRAME;

  // Handle manual early dismissal ("force_out") gracefully from the moment it was requested
  if (trigger.action === "force_out" && trigger.forceOutAtMs !== undefined) {
    const outElapsed = (nowMs - trigger.forceOutAtMs) / 1000;
    if (outElapsed < 0) {
      // Still before forceOut timestamp -> render as display
      return computeContactDisplayFrame(inSec, holdSec, totalSec, outElapsed);
    }
    if (outElapsed >= outSec) {
      return IDLE_CONTACT_FRAME;
    }
    return computeContactOutFrame(outElapsed, outSec, totalSec, inSec + holdSec + outElapsed);
  }

  // Handle manual pause ("pause") at frozen pausedElapsedMs
  if (trigger.action === "pause" && typeof trigger.pausedElapsedMs === "number") {
    const t = Math.max(0, trigger.pausedElapsedMs / 1000);
    if (t >= totalSec) {
      return IDLE_CONTACT_FRAME;
    }
    if (t < inSec) {
      return { ...computeContactInFrame(t, inSec, totalSec), phase: "PAUSED" };
    }
    if (t < inSec + holdSec) {
      const dt = t - inSec;
      return {
        ...computeContactDisplayFrame(inSec, holdSec, totalSec, dt),
        phase: "PAUSED",
      };
    }
    const outElapsed = t - (inSec + holdSec);
    return {
      ...computeContactOutFrame(outElapsed, outSec, totalSec, t),
      phase: "PAUSED",
    };
  }

  // Handle manual pin mode (stay displayed after IN until dismissed)
  if (trigger.action === "pin") {
    const t = elapsedMs / 1000;
    if (t < inSec) {
      return computeContactInFrame(t, inSec, totalSec);
    }
    const dt = t - inSec;
    const cycle = (dt / 2.2) % 1.0;
    return {
      visible: true,
      phase: "PINNED",
      elapsedSec: t,
      totalSec,
      remainingHoldSec: 0,
      spineOpacity: 1,
      spineScaleY: 1,
      cardOpacity: 1,
      cardX: 0,
      cardY: 0,
      cardReveal: 1,
      iconOpacity: 1,
      iconX: 0,
      iconScale: 1,
      iconRotate: 0,
      dividerOpacity: 1,
      dividerScaleY: 1,
      textOpacity: 1,
      textX: 0,
      textReveal: 1,
      scanBeamOpacity: 0,
      sheenProgress: 0,
      shimmerProgress: cycle,
      glow: 0.5 * (1 - Math.cos(2 * Math.PI * cycle)),
      pulse: cycle,
      wavePhase: cycle,
    };
  }

  // Standard Play-Once (NO LOOP)
  const t = elapsedMs / 1000;
  if (t >= totalSec) {
    return IDLE_CONTACT_FRAME;
  }
  if (t < inSec) {
    return computeContactInFrame(t, inSec, totalSec);
  }
  if (t < inSec + holdSec) {
    const dt = t - inSec;
    return computeContactDisplayFrame(inSec, holdSec, totalSec, dt);
  }
  const outElapsed = t - (inSec + holdSec);
  return computeContactOutFrame(outElapsed, outSec, totalSec, t);
}

function computeContactInFrame(
  t: number,
  inSec: number,
  totalSec: number
): ContactFrameState {
  const u = clamp01(t / inSec);
  const spineOpacity = easeOutCubic(u / 0.22);
  const spineScaleY = easeOutQuint(u / 0.36);

  const pCard = easeOutQuint((u - 0.05) / 0.6);
  const cardOpacity = clamp01((u - 0.03) / 0.25);
  const cardX = -28 * (1 - pCard);
  const cardY = 10 * (1 - pCard);
  const cardReveal = easeOutCubic((u - 0.05) / 0.55);

  const pIcon = easeOutBackSubtle((u - 0.09) / 0.6);
  const iconOpacity = clamp01((u - 0.09) / 0.28);
  const iconX = -48 * (1 - pIcon);
  const iconScale = 0.72 + 0.28 * pIcon;
  const iconRotate = -12 * (1 - easeOutQuint((u - 0.09) / 0.65));

  const dividerOpacity = clamp01((u - 0.22) / 0.25);
  const dividerScaleY = easeOutCubic((u - 0.22) / 0.34);

  const pText = clamp01((u - 0.26) / 0.68);
  const textReveal = easeInOutCubic(pText);
  const textOpacity = clamp01((u - 0.26) / 0.18);
  const textX = -14 * (1 - easeOutCubic(pText));
  const scanBeamOpacity =
    pText > 0.02 && pText < 0.98 ? Math.sin(Math.PI * pText) * 0.95 : 0;

  const sheenProgress = clamp01((u - 0.48) / 0.52);

  return {
    visible: true,
    phase: "IN",
    elapsedSec: t,
    totalSec,
    remainingHoldSec: Math.max(0, totalSec - t),
    spineOpacity,
    spineScaleY,
    cardOpacity,
    cardX,
    cardY,
    cardReveal,
    iconOpacity,
    iconX,
    iconScale,
    iconRotate,
    dividerOpacity,
    dividerScaleY,
    textOpacity,
    textX,
    textReveal,
    scanBeamOpacity,
    sheenProgress,
    shimmerProgress: -1,
    glow: 0.35 * easeOutCubic(u),
    pulse: 0,
    wavePhase: 0,
  };
}

function computeContactDisplayFrame(
  inSec: number,
  holdSec: number,
  totalSec: number,
  dt: number
): ContactFrameState {
  const cycle = ((Math.max(0, dt) / 2.2) % 1.0 + 1.0) % 1.0;
  const glow = 0.35 + 0.65 * (0.5 * (1 - Math.cos(2 * Math.PI * cycle)));
  return {
    visible: true,
    phase: "DISPLAY",
    elapsedSec: inSec + dt,
    totalSec,
    remainingHoldSec: Math.max(0, holdSec - dt),
    spineOpacity: 1,
    spineScaleY: 1,
    cardOpacity: 1,
    cardX: 0,
    cardY: 0,
    cardReveal: 1,
    iconOpacity: 1,
    iconX: 0,
    iconScale: 1,
    iconRotate: 0,
    dividerOpacity: 1,
    dividerScaleY: 1,
    textOpacity: 1,
    textX: 0,
    textReveal: 1,
    scanBeamOpacity: 0,
    sheenProgress: 0,
    shimmerProgress: cycle,
    glow,
    pulse: cycle,
    wavePhase: cycle,
  };
}

function computeContactOutFrame(
  outElapsed: number,
  outSec: number,
  totalSec: number,
  elapsedSec: number
): ContactFrameState {
  const u = clamp01(outElapsed / outSec);
  const textOpacity = 1 - easeInOutCubic(u / 0.72);
  const textX = -10 * easeInCubic(u / 0.72);
  const dividerOpacity = 1 - easeInOutCubic((u - 0.08) / 0.68);
  const dividerScaleY = 1 - 0.4 * easeInCubic((u - 0.08) / 0.68);
  const iconOpacity = 1 - easeInOutCubic((u - 0.14) / 0.68);
  const iconScale = 1 - 0.15 * easeInCubic((u - 0.14) / 0.68);
  const cardReveal = 1 - easeInCubic((u - 0.22) / 0.68);
  const cardOpacity = 1 - easeInCubic((u - 0.28) / 0.64);
  const cardX = -20 * easeInCubic((u - 0.22) / 0.68);
  const spineScaleY = 1 - easeInCubic((u - 0.45) / 0.52);
  const spineOpacity = 1 - easeInCubic((u - 0.52) / 0.48);

  return {
    visible: true,
    phase: "OUT",
    elapsedSec,
    totalSec,
    remainingHoldSec: 0,
    spineOpacity,
    spineScaleY,
    cardOpacity,
    cardX,
    cardY: 0,
    cardReveal,
    iconOpacity,
    iconX: 0,
    iconScale,
    iconRotate: 0,
    dividerOpacity,
    dividerScaleY,
    textOpacity,
    textX,
    textReveal: 1,
    scanBeamOpacity: 0,
    sheenProgress: 0,
    shimmerProgress: -1,
    glow: 0.35 * (1 - easeInCubic(u / 0.55)),
    pulse: 0,
    wavePhase: 0,
  };
}

export interface LowerThirdFrameState {
  visible: boolean;
  phase: "IDLE" | "IN" | "DISPLAY" | "OUT";
  progress: number;
  rawU: number;
  logoProgress: number;
  cardReveal: number;
  textProgress: number;
  badgeProgress: number;
  sheenProgress: number;
  opacity: number;
}

const IDLE_LT_FRAME: LowerThirdFrameState = {
  visible: false,
  phase: "IDLE",
  progress: 0,
  rawU: 0,
  logoProgress: 0,
  cardReveal: 0,
  textProgress: 0,
  badgeProgress: 0,
  sheenProgress: 0,
  opacity: 0,
};

/**
 * Computes Lower-Third animation progress supporting manual show/hide
 * as well as optional timed auto-hide (no loop).
 */
export function computeLowerThirdFrame(
  config: LowerThirdConfig,
  nowMs: number
): LowerThirdFrameState {
  const trigger = config.trigger;
  const inSec = Math.max(0.35, (config.inDurationMs || 1150) / 1000);
  const outSec = Math.max(0.35, (config.outDurationMs || 850) / 1000);

  if (!trigger) {
    if (!config.visible) return IDLE_LT_FRAME;
    return {
      visible: true,
      phase: "DISPLAY",
      progress: 1,
      rawU: 1,
      logoProgress: 1,
      cardReveal: 1,
      textProgress: 1,
      badgeProgress: 1,
      sheenProgress: 0,
      opacity: 1,
    };
  }

  const elapsedSec = Math.max(0, (nowMs - trigger.startedAtMs) / 1000);

  if (trigger.action === "hide") {
    if (elapsedSec >= outSec) return IDLE_LT_FRAME;
    const u = clamp01(elapsedSec / outSec);
    const inv = 1 - easeInOutCubic(u);
    return {
      visible: true,
      phase: "OUT",
      progress: inv,
      rawU: 1 - u,
      logoProgress: 1 - easeInCubic((u - 0.1) / 0.85),
      cardReveal: 1 - easeInCubic((u - 0.15) / 0.85),
      textProgress: 1 - easeInOutCubic(u / 0.65),
      badgeProgress: 1 - easeInOutCubic(u / 0.6),
      sheenProgress: 0,
      opacity: 1 - easeInCubic((u - 0.35) / 0.65),
    };
  }

  // action === "show"
  const autoHideSec = trigger.autoHideSec;
  if (autoHideSec > 0) {
    const totalSec = inSec + autoHideSec + outSec;
    if (elapsedSec >= totalSec) return IDLE_LT_FRAME;
    if (elapsedSec >= inSec + autoHideSec) {
      const u = clamp01((elapsedSec - (inSec + autoHideSec)) / outSec);
      const inv = 1 - easeInOutCubic(u);
      return {
        visible: true,
        phase: "OUT",
        progress: inv,
        rawU: 1 - u,
        logoProgress: 1 - easeInCubic((u - 0.1) / 0.85),
        cardReveal: 1 - easeInCubic((u - 0.15) / 0.85),
        textProgress: 1 - easeInOutCubic(u / 0.65),
        badgeProgress: 1 - easeInOutCubic(u / 0.6),
        sheenProgress: 0,
        opacity: 1 - easeInCubic((u - 0.35) / 0.65),
      };
    }
  }

  if (elapsedSec < inSec) {
    const u = clamp01(elapsedSec / inSec);
    return {
      visible: true,
      phase: "IN",
      progress: easeOutQuint(u),
      rawU: u,
      logoProgress: easeOutBackSubtle((u - 0.04) / 0.68),
      cardReveal: easeOutQuint((u - 0.1) / 0.72),
      textProgress: easeOutCubic((u - 0.28) / 0.64),
      badgeProgress: easeOutCubic((u - 0.22) / 0.56),
      sheenProgress: clamp01((u - 0.5) / 0.5),
      opacity: clamp01(u / 0.22),
    };
  }

  return {
    visible: true,
    phase: "DISPLAY",
    progress: 1,
    rawU: 1,
    logoProgress: 1,
    cardReveal: 1,
    textProgress: 1,
    badgeProgress: 1,
    sheenProgress: 0,
    opacity: 1,
  };
}

export interface MasterLayoutOffsets {
  bottomClearancePx: number;
  topClearancePx: number;
  sideMarginPx: number;
}

/**
 * Calculates collision-free clearance offsets on the 1920x1080 Master canvas
 * so Lower-Third and Contact overlays automatically glide above the Ticker
 * when the Ticker is live.
 */
export function computeMasterLayoutOffsets(
  ticker: Pick<TickerConfig, "visible" | "heightPx" | "bottomOffsetPx"> & { scale?: number }
): MasterLayoutOffsets {
  const sideMarginPx = 48;
  const topClearancePx = 42;
  const baseBottomPx = 42;
  const tickerNearBottom = ticker.visible && ticker.bottomOffsetPx <= 180;
  const tickerFootprint = tickerNearBottom
    ? ticker.heightPx * (ticker.scale ?? 1) + ticker.bottomOffsetPx + 20
    : 0;
  return {
    bottomClearancePx: Math.max(baseBottomPx, tickerFootprint),
    topClearancePx,
    sideMarginPx,
  };
}
