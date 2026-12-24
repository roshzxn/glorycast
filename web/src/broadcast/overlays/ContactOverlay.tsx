import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { resolveBroadcastAssetUrl } from "../lib/api";
import { hexToRgba, resolveFontStack } from "../lib/colors";
import { DEFAULT_CONTACT_STYLE, resolveEffectiveStyle } from "../shared/presets";
import {
  clamp01,
  computeContactFrame,
  easeOutCubic,
  type ContactFrameState,
} from "../shared/timelines";
import type {
  ContactConfig,
  ContactIconKind,
  LogoAsset,
  OverlayThemeStyle,
} from "../shared/types";

interface ContactOverlayProps {
  config: ContactConfig;
  theme: OverlayThemeStyle;
  logos: LogoAsset[];
  bottomOffsetPx: number;
  topOffsetPx: number;
  sideMarginPx: number;
  serverOffsetMs: number;
  seekMs?: number | null;
  zIndex?: number;
  forcePreview?: boolean;
  isGhost?: boolean;
  disableTransition?: boolean;
}

function ContactGlyph({
  kind,
  logoUrl,
  isCircle,
  glyphPx,
  arc1Ref,
  arc2Ref,
}: {
  kind: ContactIconKind;
  logoUrl?: string;
  isCircle: boolean;
  glyphPx: number;
  arc1Ref: React.RefObject<SVGPathElement | null>;
  arc2Ref: React.RefObject<SVGPathElement | null>;
}) {
  if (kind === "logo" && logoUrl) {
    return (
      <img
        src={logoUrl}
        alt="Church Logo"
        style={{
          width: "100%",
          height: "100%",
          borderRadius: isCircle ? "50%" : "14px",
          backgroundColor: "#ffffff",
          objectFit: "contain",
          padding: "2px",
        }}
      />
    );
  }

  if (kind === "whatsapp") {
    return (
      <svg viewBox="0 0 28 28" width={glyphPx} height={glyphPx} fill="none">
        <path
          d="M14 3.2A10.6 10.6 0 0 0 4.9 19.3L3.5 24.5l5.4-1.4A10.6 10.6 0 1 0 14 3.2Z"
          stroke="#ffffff"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <path
          d="M10.8 10.2c-.3-.6-.6-.6-.9-.6h-.7c-.3 0-.7.1-1 .5-.4.4-1.3 1.2-1.3 3 0 1.7 1.3 3.4 1.5 3.6.2.3 2.5 3.9 6.2 5.3 3 1.2 3.7.9 4.3.8.7-.1 2.1-.8 2.4-1.7.3-.8.3-1.5.2-1.7-.1-.2-.3-.3-.7-.5l-2.3-1.1c-.3-.1-.6-.2-.8.2-.3.4-1 1.2-1.2 1.4-.2.3-.4.3-.8.1-.4-.2-1.5-.6-2.9-1.8-1.1-1-1.8-2.2-2-2.5-.2-.4 0-.6.1-.8.2-.2.4-.4.6-.7.2-.2.3-.4.4-.6.1-.3.1-.5 0-.7l-1-2.5Z"
          fill="#ffffff"
        />
      </svg>
    );
  }

  if (kind === "prayer") {
    return (
      <svg viewBox="0 0 28 28" width={glyphPx} height={glyphPx} fill="none">
        <path
          d="M14 3v22M8 10h12"
          stroke="#ffffff"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (kind === "giving") {
    return (
      <svg viewBox="0 0 28 28" width={glyphPx} height={glyphPx} fill="none">
        <path
          d="M14 23.5s-8.2-5-8.2-11.2A4.8 4.8 0 0 1 14 9.1a4.8 4.8 0 0 1 8.2 3.2c0 6.2-8.2 11.2-8.2 11.2Z"
          fill="#ffffff"
        />
      </svg>
    );
  }

  if (kind === "globe") {
    return (
      <svg viewBox="0 0 28 28" width={glyphPx} height={glyphPx} fill="none">
        <circle cx="14" cy="14" r="9.5" stroke="#ffffff" strokeWidth="2.1" />
        <ellipse cx="14" cy="14" rx="4.5" ry="9.5" stroke="#ffffff" strokeWidth="1.8" />
        <path d="M5 14h18" stroke="#ffffff" strokeWidth="1.8" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 28 28" width={glyphPx} height={glyphPx} fill="none">
      <g transform="translate(1, 3)">
        <path
          d="M19.5 15.2v2.6a1.8 1.8 0 0 1-1.96 1.8 17.8 17.8 0 0 1-7.77-2.76 17.5 17.5 0 0 1-5.4-5.4 17.8 17.8 0 0 1-2.76-7.8A1.8 1.8 0 0 1 3.4 1.7h2.6a1.8 1.8 0 0 1 1.8 1.55c.11.86.32 1.71.63 2.53.23.62.08 1.32-.4 1.79l-1.1 1.1a14.4 14.4 0 0 0 5.4 5.4l1.1-1.1c.47-.48 1.17-.63 1.79-.4.82.31 1.67.52 2.53.63a1.8 1.8 0 0 1 1.55 1.8z"
          fill="#ffffff"
        />
      </g>
      <path
        ref={arc1Ref}
        d="M17.2 7.2a4.6 4.6 0 0 1 3.6 3.6"
        stroke="#ffffff"
        strokeWidth="2"
        strokeLinecap="round"
        opacity={0.55}
      />
      <path
        ref={arc2Ref}
        d="M18.6 4.0a8.1 8.1 0 0 1 5.4 5.4"
        stroke="#ffffff"
        strokeWidth="2"
        strokeLinecap="round"
        opacity={0.35}
      />
    </svg>
  );
}

/**
 * Contact No. Broadcast Overlay:
 * - Zero React reconciliations during 60/120fps animations (updates refs directly).
 * - Strict NO-LOOP play-once timeline with Pause / Resume & Pin support.
 * - Full LayerStyleOverride + 6 positions (including top_center) + 4 layout variants.
 */
export function ContactOverlay({
  config,
  theme,
  logos,
  bottomOffsetPx,
  topOffsetPx,
  sideMarginPx,
  serverOffsetMs,
  seekMs = null,
  zIndex = 20,
  forcePreview = false,
  isGhost = false,
  disableTransition = false,
}: ContactOverlayProps) {
  const cs = useMemo(
    () => ({ ...DEFAULT_CONTACT_STYLE, ...(config.style ?? {}) }),
    [config.style]
  );
  const effectiveStyle = useMemo(
    () => resolveEffectiveStyle(theme, cs),
    [theme, cs]
  );

  const [isVisible, setIsVisible] = useState<boolean>(() => {
    const t = seekMs !== null ? seekMs : Date.now() + serverOffsetMs;
    return computeContactFrame(config.trigger, t).visible;
  });

  const spineRef = useRef<HTMLDivElement>(null);
  const splitBadgeRef = useRef<HTMLDivElement>(null);
  const cardMotionRef = useRef<HTMLDivElement>(null);
  const shadowBoxRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const auraRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);
  const iconWrapRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const dividerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const scanBeamRef = useRef<HTMLDivElement>(null);
  const arc1Ref = useRef<SVGPathElement>(null);
  const arc2Ref = useRef<SVGPathElement>(null);

  const applyFrame = useCallback(
    (frame: ContactFrameState) => {
      const isTop = config.position.startsWith("top_");
      const isPopAnim = config.animation === "glass_pop";
      const isSlideAnim = config.animation === "minimal_slide";
      const isScanAnim = config.animation === "obsidian_scan";

      const motionX = isPopAnim || isSlideAnim ? 0 : frame.cardX;
      const motionY = isSlideAnim
        ? (isTop ? -36 : 36) * (1 - frame.cardReveal)
        : frame.cardY;
      const motionScale = isPopAnim ? 0.84 + 0.16 * frame.cardReveal : 1;
      const transformStr = `translate3d(${motionX}px, ${motionY}px, 0) scale(${motionScale})`;

      if (spineRef.current) {
        spineRef.current.style.opacity = String(frame.spineOpacity);
        spineRef.current.style.transform = `scaleY(${frame.spineScaleY})`;
      }

      if (splitBadgeRef.current) {
        splitBadgeRef.current.style.opacity = String(frame.cardOpacity);
        splitBadgeRef.current.style.transform = transformStr;
      }

      if (cardMotionRef.current) {
        cardMotionRef.current.style.opacity = String(frame.cardOpacity);
        cardMotionRef.current.style.transform = transformStr;
      }

      const wipeMode = !isPopAnim && !isSlideAnim && frame.cardReveal < 0.999;
      const revealFrac = wipeMode ? clamp01(frame.cardReveal) : 1;
      const revealFade = wipeMode ? clamp01(revealFrac * 1.35) : 1;

      if (shadowBoxRef.current) {
        shadowBoxRef.current.style.width = `${(revealFrac * 100).toFixed(2)}%`;
        shadowBoxRef.current.style.opacity = String(revealFade);
      }

      if (cardRef.current) {
        if (!wipeMode) {
          cardRef.current.style.clipPath = "none";
        } else {
          const clipPct = ((1 - revealFrac) * 100).toFixed(2);
          cardRef.current.style.clipPath = `inset(0 ${clipPct}% 0 0 round ${radiusForClip}px)`;
        }
      }

      if (auraRef.current) {
        auraRef.current.style.width = `calc(${(revealFrac * 100).toFixed(2)}% + 16px)`;
        auraRef.current.style.opacity = String(
          (0.35 + 0.45 * frame.glow) * revealFade
        );
      }

      if (sheenRef.current) {
        const active =
          effectiveStyle.enableSheen &&
          frame.sheenProgress > 0.01 &&
          frame.sheenProgress < 0.99;
        if (active) {
          sheenRef.current.style.display = "block";
          sheenRef.current.style.left = `${-25 + frame.sheenProgress * 145}%`;
          sheenRef.current.style.opacity = String(Math.sin(Math.PI * frame.sheenProgress));
        } else {
          sheenRef.current.style.display = "none";
        }
      }

      if (iconWrapRef.current) {
        iconWrapRef.current.style.opacity = String(frame.iconOpacity);
        iconWrapRef.current.style.transform = `translate3d(${frame.iconX}px, 0, 0) scale(${frame.iconScale}) rotate(${frame.iconRotate}deg)`;
      }

      if (ringRef.current) {
        const ringProgress = easeOutCubic(frame.pulse);
        const ringOpacity =
          cs.showPulseRing && frame.pulse > 0 && frame.pulse < 1
            ? (1 - ringProgress) * 0.55 * frame.iconOpacity
            : 0;
        if (ringOpacity > 0.01) {
          ringRef.current.style.display = "block";
          ringRef.current.style.opacity = String(ringOpacity);
          ringRef.current.style.transform = `scale(${1 + 0.36 * ringProgress})`;
        } else {
          ringRef.current.style.display = "none";
        }
      }

      if (arc1Ref.current) {
        const a1 =
          frame.wavePhase > 0
            ? 0.25 + 0.7 * (0.5 - 0.5 * Math.cos(2 * Math.PI * frame.wavePhase))
            : 0.55;
        arc1Ref.current.setAttribute("opacity", a1.toFixed(3));
      }
      if (arc2Ref.current) {
        const a2 =
          frame.wavePhase > 0
            ? 0.15 +
              0.75 *
                (0.5 - 0.5 * Math.cos(2 * Math.PI * ((frame.wavePhase + 0.8) % 1)))
            : 0.35;
        arc2Ref.current.setAttribute("opacity", a2.toFixed(3));
      }

      if (dividerRef.current) {
        dividerRef.current.style.opacity = String(frame.dividerOpacity);
        dividerRef.current.style.transform = `scaleY(${frame.dividerScaleY})`;
      }

      const textRevealPct = (frame.textReveal * 100).toFixed(2);
      if (textRef.current) {
        textRef.current.style.opacity = String(frame.textOpacity);
        textRef.current.style.transform = `translate3d(${frame.textX}px, 0, 0)`;
        if (!isScanAnim || frame.textReveal >= 0.999) {
          textRef.current.style.webkitMaskImage = "none";
          textRef.current.style.maskImage = "none";
        } else {
          const textFeatherStart = Math.max(0, frame.textReveal * 100 - 8).toFixed(2);
          const maskExpr = `linear-gradient(90deg, #000 0%, #000 ${textFeatherStart}%, transparent ${textRevealPct}%)`;
          textRef.current.style.webkitMaskImage = maskExpr;
          textRef.current.style.maskImage = maskExpr;
        }
      }

      if (scanBeamRef.current) {
        if (isScanAnim && cs.showScanBeam && frame.scanBeamOpacity > 0.01) {
          scanBeamRef.current.style.display = "block";
          scanBeamRef.current.style.left = `${textRevealPct}%`;
          scanBeamRef.current.style.opacity = String(frame.scanBeamOpacity);
        } else {
          scanBeamRef.current.style.display = "none";
        }
      }
    },
    [
      config.position,
      config.animation,
      cs.showPulseRing,
      cs.showScanBeam,
      cs.layoutVariant,
      cs.borderRadiusPx,
      effectiveStyle.borderRadiusPx,
      effectiveStyle.enableSheen,
    ]
  );

  const STATIC_PREVIEW_FRAME: ContactFrameState = {
    visible: true,
    phase: "PINNED",
    elapsedSec: 2,
    totalSec: 15,
    remainingHoldSec: 12,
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
    shimmerProgress: -1,
    glow: 0.3,
    pulse: 0,
    wavePhase: 0,
  };

  useLayoutEffect(() => {
    const t = seekMs !== null ? seekMs : Date.now() + serverOffsetMs;
    const frame = computeContactFrame(config.trigger, t);
    setIsVisible(frame.visible);
    if (frame.visible) {
      applyFrame(frame);
    } else if (forcePreview) {
      applyFrame(STATIC_PREVIEW_FRAME);
    }
  }, [config.trigger, seekMs, serverOffsetMs, forcePreview, applyFrame]);

  useEffect(() => {
    if (!isVisible) {
      if (forcePreview) {
        applyFrame(STATIC_PREVIEW_FRAME);
      }
      return;
    }
    const t0 = seekMs !== null ? seekMs : Date.now() + serverOffsetMs;
    const initial = computeContactFrame(config.trigger, t0);
    applyFrame(initial);

    if (seekMs !== null) return;
    if (!config.trigger || initial.phase === "PAUSED" || initial.phase === "PINNED") {
      return;
    }

    let rafId = 0;
    let holdTimer: number | null = null;
    let disposed = false;

    const runLoop = () => {
      if (disposed) return;
      const now = Date.now() + serverOffsetMs;
      const frame = computeContactFrame(config.trigger, now);
      if (!frame.visible) {
        setIsVisible(false);
        return;
      }
      applyFrame(frame);
      if (frame.phase === "IN" || frame.phase === "OUT") {
        rafId = requestAnimationFrame(runLoop);
      } else if (frame.phase === "DISPLAY" && config.trigger) {
        const outStartMs =
          config.trigger.startedAtMs +
          config.trigger.inDurationMs +
          config.trigger.holdDurationMs;
        const waitMs = Math.max(16, outStartMs - now);
        holdTimer = window.setTimeout(() => {
          if (!disposed) {
            rafId = requestAnimationFrame(runLoop);
          }
        }, waitMs);
      }
    };

    if (initial.phase === "IN" || initial.phase === "OUT") {
      rafId = requestAnimationFrame(runLoop);
    } else if (initial.phase === "DISPLAY") {
      const outStartMs =
        config.trigger.startedAtMs +
        config.trigger.inDurationMs +
        config.trigger.holdDurationMs;
      const waitMs = Math.max(16, outStartMs - t0);
      holdTimer = window.setTimeout(() => {
        if (!disposed) {
          rafId = requestAnimationFrame(runLoop);
        }
      }, waitMs);
    }

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (holdTimer !== null) window.clearTimeout(holdTimer);
    };
  }, [isVisible, forcePreview, config.trigger, seekMs, serverOffsetMs, applyFrame]);

  const activeItem =
    config.items.find(
      (i) => i.id === (config.trigger?.itemId || config.activeItemId)
    ) ?? config.items[0];

  if ((!isVisible && !forcePreview) || !activeItem) return null;

  const fontStack = resolveFontStack(
    effectiveStyle.primaryFont,
    effectiveStyle.tamilFont
  );
  const iconBg1 = cs.useCustomColors ? cs.iconBgPrimary : effectiveStyle.accentPrimary;
  const iconBg2 = cs.useCustomColors ? cs.iconBgSecondary : effectiveStyle.accentSecondary;

  const isMinimalStrip = cs.layoutVariant === "minimal_strip";
  const isCompactPill = cs.layoutVariant === "compact_pill";
  const isSplitBadge = cs.layoutVariant === "split_badge_card";
  const isFullBanner = cs.layoutVariant === "full_banner";

  const effectiveOpacity = isMinimalStrip
    ? Math.min(effectiveStyle.bgOpacity, 0.72)
    : effectiveStyle.bgOpacity;
  const bgGradient = `linear-gradient(145deg, ${hexToRgba(effectiveStyle.bgPrimary, effectiveOpacity)} 0%, ${hexToRgba(effectiveStyle.bgSecondary, effectiveOpacity)} 100%)`;
  const borderCss =
    effectiveStyle.borderWidthPx > 0 && effectiveStyle.borderOpacity > 0
      ? `${effectiveStyle.borderWidthPx}px solid ${hexToRgba(effectiveStyle.borderColor, effectiveStyle.borderOpacity)}`
      : "none";

  const radiusPx =
    cs.borderRadiusPx >= 0
      ? cs.borderRadiusPx
      : isCompactPill
        ? 999
        : effectiveStyle.borderRadiusPx;
  const radiusForClip = Math.min(radiusPx, 999);

  const isTop = config.position.startsWith("top_");
  const posStyle: React.CSSProperties = {
    position: "absolute",
    transition: disableTransition
      ? "none"
      : "bottom 0.4s cubic-bezier(0.16, 1, 0.3, 1), top 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
    transform: `translate3d(${config.offsetX}px, 0, 0) scale(${config.scale})`,
    contain: "layout style",
    zIndex,
    opacity: isGhost ? 0.65 : undefined,
  };

  if (isTop) {
    posStyle.top = `${topOffsetPx + config.offsetY}px`;
  } else {
    posStyle.bottom = `${bottomOffsetPx - config.offsetY}px`;
  }

  if (isFullBanner) {
    posStyle.left = "0px";
    posStyle.right = "0px";
    posStyle.width = "1920px";
    posStyle.transform = `translate3d(${config.offsetX}px, 0, 0) scale(${config.scale})`;
    posStyle.transformOrigin = isTop ? "top center" : "bottom center";
  } else if (config.position.endsWith("_left")) {
    posStyle.left = `${sideMarginPx}px`;
    posStyle.transformOrigin = isTop ? "top left" : "bottom left";
  } else if (config.position.endsWith("_right")) {
    posStyle.right = `${sideMarginPx}px`;
    posStyle.transformOrigin = isTop ? "top right" : "bottom right";
  } else {
    posStyle.left = "50%";
    posStyle.transform = `translate3d(calc(-50% + ${config.offsetX}px), 0, 0) scale(${config.scale})`;
    posStyle.transformOrigin = isTop ? "top center" : "bottom center";
  }

  const isPopAnim = config.animation === "glass_pop";
  const showIconBox = cs.showIcon && cs.iconShape !== "none";
  const isCircleIcon = cs.iconShape === "circle";
  const iconBoxRadius = isCircleIcon
    ? "50%"
    : `${Math.max(10, Math.round(cs.iconSizePx * 0.26))}px`;
  const rawLogoUrl = logos.find((l) => l.id === cs.logoId)?.url ?? logos[0]?.url;
  const logoUrl = rawLogoUrl ? resolveBroadcastAssetUrl(rawLogoUrl) : undefined;

  const showSpineEl = cs.showSpine && !isCompactPill && !isPopAnim && !isFullBanner;
  const showDividerEl = cs.showDivider && showIconBox && !isCompactPill && !isFullBanner;

  if (isFullBanner) {
    return (
      <div data-obs-source="contact" style={posStyle}>
        <div ref={cardMotionRef} style={{ width: "100%", willChange: "transform, opacity" }}>
          <div
            ref={cardRef}
            style={{
              position: "relative",
              width: "100%",
              display: "grid",
              gridTemplateColumns: "1fr auto 1fr",
              alignItems: "center",
              gap: "42px",
              padding: `${cs.paddingY}px ${cs.paddingX}px`,
              borderRadius: `${radiusPx}px`,
              background: bgGradient,
              backdropFilter:
                effectiveStyle.backdropBlurPx > 0
                  ? `blur(${effectiveStyle.backdropBlurPx}px)`
                  : undefined,
              WebkitBackdropFilter:
                effectiveStyle.backdropBlurPx > 0
                  ? `blur(${effectiveStyle.backdropBlurPx}px)`
                  : undefined,
              border: borderCss,
              boxShadow: effectiveStyle.accentGlow
                ? `0 18px 42px rgba(0,0,0,0.48), 0 0 28px ${hexToRgba(effectiveStyle.accentPrimary, 0.24)}`
                : "none",
              overflow: "hidden",
              transform: "translateZ(0)",
            }}
          >
            <div ref={sheenRef} className="broadcast-sheen-streak" style={{ display: "none" }} />

            {/* Left Label / Title */}
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                textAlign: "center",
                fontFamily: fontStack,
                fontSize: `${cs.labelFontSizePx}px`,
                fontWeight: 800,
                lineHeight: 1.08,
                color: effectiveStyle.textPrimary,
                textShadow: effectiveStyle.textShadow
                  ? "0 2px 10px rgba(0,0,0,0.65)"
                  : "none",
                minWidth: 0,
              }}
            >
              {activeItem.label}
            </div>

            {/* Center Emblem */}
            {showIconBox && (
              <div
                ref={iconWrapRef}
                style={{
                  position: "relative",
                  width: `${cs.iconSizePx}px`,
                  height: `${cs.iconSizePx}px`,
                  flexShrink: 0,
                  borderRadius: iconBoxRadius,
                  overflow: "hidden",
                  backgroundColor: "#ffffff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  willChange: "transform, opacity",
                }}
              >
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="Berachah Logo"
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "contain",
                      padding: "2px",
                    }}
                  />
                ) : (
                  <ContactGlyph
                    kind={activeItem.iconKind}
                    logoUrl={logoUrl}
                    isCircle={isCircleIcon}
                    glyphPx={Math.max(24, Math.round(cs.iconSizePx * 0.56))}
                    arc1Ref={arc1Ref}
                    arc2Ref={arc2Ref}
                  />
                )}
              </div>
            )}

            {/* Right Subtext + Number */}
            <div
              ref={textRef}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                gap: "4px",
                minWidth: 0,
                willChange: "transform, opacity",
              }}
            >
              {activeItem.subText.trim() && (
                <span
                  style={{
                    fontFamily: fontStack,
                    fontSize: `${cs.subTextFontSizePx}px`,
                    fontWeight: 800,
                    lineHeight: 1.12,
                    color: effectiveStyle.textSecondary,
                    textShadow: effectiveStyle.textShadow
                      ? "0 2px 8px rgba(0,0,0,0.65)"
                      : "none",
                  }}
                >
                  {activeItem.subText}
                </span>
              )}
              <span
                style={{
                  fontFamily: fontStack,
                  fontSize: `${cs.numberFontSizePx}px`,
                  fontWeight: 800,
                  letterSpacing: `${cs.letterSpacingPx}px`,
                  lineHeight: 1.1,
                  fontVariantNumeric: "tabular-nums",
                  color: effectiveStyle.textPrimary,
                  textShadow: effectiveStyle.textShadow
                    ? "0 2px 10px rgba(0,0,0,0.72)"
                    : "none",
                  whiteSpace: "nowrap",
                }}
              >
                {activeItem.numberText}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-obs-source="contact" style={posStyle}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: "12px" }}>
        {showSpineEl && (
          <div
            ref={spineRef}
            style={{
              width: "5px",
              height: `${Math.max(60, cs.iconSizePx + cs.paddingY * 1.4)}px`,
              borderRadius: "999px",
              background: `linear-gradient(180deg, ${effectiveStyle.accentSecondary} 0%, ${effectiveStyle.accentPrimary} 100%)`,
              boxShadow: effectiveStyle.accentGlow
                ? `0 0 18px ${hexToRgba(effectiveStyle.accentPrimary, 0.78)}`
                : undefined,
              willChange: "transform, opacity",
            }}
          />
        )}

        <div style={{ position: "relative" }}>
          {isSplitBadge && activeItem.label.trim() && (
            <div
              ref={splitBadgeRef}
              style={{
                display: "inline-block",
                marginBottom: "6px",
                padding: "4px 14px",
                borderRadius: "999px",
                backgroundColor: effectiveStyle.badgeBg,
                color: effectiveStyle.badgeText,
                fontFamily: fontStack,
                fontSize: `${cs.labelFontSizePx}px`,
                fontWeight: 800,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                boxShadow: "0 8px 18px rgba(0,0,0,0.35)",
                willChange: "transform, opacity",
              }}
            >
              {activeItem.label}
            </div>
          )}

          <div
            ref={cardMotionRef}
            style={{
              position: "relative",
              display: "inline-block",
              willChange: "transform, opacity",
            }}
          >
            <div
              ref={shadowBoxRef}
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width: "100%",
                borderRadius: `${radiusPx}px`,
                boxShadow: "0 20px 44px rgba(0,0,0,0.56)",
                pointerEvents: "none",
                willChange: "width, opacity",
              }}
            />

            {effectiveStyle.accentGlow && (
              <div
                ref={auraRef}
                style={{
                  position: "absolute",
                  top: "-8px",
                  bottom: "-8px",
                  left: "-8px",
                  width: "calc(100% + 16px)",
                  borderRadius: `${radiusPx + 8}px`,
                  background: `radial-gradient(ellipse at 50% 50%, ${hexToRgba(effectiveStyle.accentPrimary, 0.34)} 0%, transparent 72%)`,
                  filter: "blur(16px)",
                  pointerEvents: "none",
                  willChange: "width, opacity",
                }}
              />
            )}

            <div
              ref={cardRef}
              style={{
                position: "relative",
                display: "inline-flex",
                alignItems: "center",
                gap: isCompactPill ? "14px" : "18px",
                padding: `${cs.paddingY}px ${cs.paddingX}px ${cs.paddingY}px ${showIconBox ? Math.max(12, Math.round(cs.paddingX * 0.65)) : cs.paddingX}px`,
                borderRadius: `${radiusPx}px`,
                background: bgGradient,
                backdropFilter:
                  effectiveStyle.backdropBlurPx > 0
                    ? `blur(${effectiveStyle.backdropBlurPx}px)`
                    : undefined,
                WebkitBackdropFilter:
                  effectiveStyle.backdropBlurPx > 0
                    ? `blur(${effectiveStyle.backdropBlurPx}px)`
                    : undefined,
                border: borderCss,
                borderTop: isMinimalStrip
                  ? `2px solid ${effectiveStyle.accentPrimary}`
                  : config.animation === "brand_ribbon"
                    ? `3px solid ${effectiveStyle.accentPrimary}`
                    : borderCss,
                overflow: "hidden",
              }}
            >
            <div
              ref={sheenRef}
              className="broadcast-sheen-streak"
              style={{ display: "none" }}
            />

            {showIconBox && (
              <div
                ref={iconWrapRef}
                style={{
                  position: "relative",
                  width: `${cs.iconSizePx + 4}px`,
                  height: `${cs.iconSizePx + 4}px`,
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  willChange: "transform, opacity",
                }}
              >
                <div
                  ref={ringRef}
                  style={{
                    display: "none",
                    position: "absolute",
                    inset: 0,
                    borderRadius: iconBoxRadius,
                    border: `2px solid ${effectiveStyle.accentSecondary}`,
                    willChange: "transform, opacity",
                  }}
                />
                <div
                  style={{
                    width: `${cs.iconSizePx}px`,
                    height: `${cs.iconSizePx}px`,
                    borderRadius: iconBoxRadius,
                    background: `linear-gradient(140deg, ${iconBg1} 0%, ${iconBg2} 100%)`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: `0 10px 22px ${hexToRgba(iconBg1, 0.45)}`,
                  }}
                >
                  <ContactGlyph
                    kind={activeItem.iconKind}
                    logoUrl={logoUrl}
                    isCircle={isCircleIcon}
                    glyphPx={Math.max(20, Math.round(cs.iconSizePx * 0.52))}
                    arc1Ref={arc1Ref}
                    arc2Ref={arc2Ref}
                  />
                </div>
              </div>
            )}

            {showDividerEl && (
              <div
                ref={dividerRef}
                style={{
                  width: "2px",
                  height: `${Math.max(38, Math.round(cs.iconSizePx * 0.9))}px`,
                  borderRadius: "999px",
                  background: `linear-gradient(180deg, transparent, ${hexToRgba(effectiveStyle.borderColor, 0.4)}, transparent)`,
                  flexShrink: 0,
                  willChange: "transform, opacity",
                }}
              />
            )}

            <div style={{ position: "relative", minWidth: 0 }}>
              <div
                ref={textRef}
                style={{
                  display: "flex",
                  flexDirection: isCompactPill ? "row" : "column",
                  alignItems: isCompactPill ? "center" : "flex-start",
                  gap: isCompactPill ? "14px" : "2px",
                  willChange: "transform, opacity",
                }}
              >
                {!isSplitBadge && activeItem.label.trim() && (
                  <span
                    style={{
                      fontFamily: fontStack,
                      fontSize: `${cs.labelFontSizePx}px`,
                      fontWeight: 800,
                      letterSpacing: "0.11em",
                      textTransform: "uppercase",
                      color: isCompactPill
                        ? effectiveStyle.badgeText
                        : effectiveStyle.accentSecondary,
                      backgroundColor: isCompactPill
                        ? effectiveStyle.badgeBg
                        : "transparent",
                      padding: isCompactPill ? "4px 12px" : 0,
                      borderRadius: isCompactPill ? "999px" : 0,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {activeItem.label}
                  </span>
                )}

                <span
                  style={{
                    fontFamily: fontStack,
                    fontSize: `${cs.numberFontSizePx}px`,
                    fontWeight: 800,
                    letterSpacing: `${cs.letterSpacingPx}px`,
                    lineHeight: 1.1,
                    fontVariantNumeric: "tabular-nums",
                    color: effectiveStyle.textPrimary,
                    whiteSpace: "nowrap",
                    textShadow: effectiveStyle.textShadow
                      ? "0 2px 10px rgba(0,0,0,0.72)"
                      : "none",
                  }}
                >
                  {activeItem.numberText}
                </span>

                {activeItem.subText.trim() && (
                  <span
                    style={{
                      fontFamily: fontStack,
                      fontSize: `${cs.subTextFontSizePx}px`,
                      fontWeight: 600,
                      color: effectiveStyle.textSecondary,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {activeItem.subText}
                  </span>
                )}
              </div>

              <div
                ref={scanBeamRef}
                className="broadcast-scan-beam"
                style={{ display: "none" }}
              />
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
