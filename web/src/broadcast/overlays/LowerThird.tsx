import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { resolveBroadcastAssetUrl } from "../lib/api";
import { hexToRgba, resolveFontStack } from "../lib/colors";
import { resolveEffectiveStyle } from "../shared/presets";
import {
  clamp01,
  computeLowerThirdFrame,
  type LowerThirdFrameState,
} from "../shared/timelines";
import type {
  LogoAsset,
  LowerThirdAnimation,
  LowerThirdConfig,
  LowerThirdLayoutVariant,
  OverlayThemeStyle,
} from "../shared/types";

interface LowerThirdProps {
  config: LowerThirdConfig;
  theme: OverlayThemeStyle;
  logos: LogoAsset[];
  bottomOffsetPx: number;
  sideMarginPx: number;
  serverOffsetMs: number;
  seekMs?: number | null;
  zIndex?: number;
  forcePreview?: boolean;
  isGhost?: boolean;
  disableTransition?: boolean;
}

function computeRigTransform(
  anim: LowerThirdAnimation,
  variant: LowerThirdLayoutVariant,
  frame: LowerThirdFrameState
): { transform: string; opacity: number } {
  let tx = 0;
  let ty = 0;
  let sc = 1;
  let extra = "";
  let opacity = frame.opacity;

  if (anim === "elastic_pop") {
    if (frame.phase === "IN") {
      const u = frame.rawU;
      const spring = 1 - Math.exp(-5.6 * u) * Math.cos(Math.PI * 2.4 * u);
      sc = 0.68 + 0.32 * spring;
    } else {
      sc = 0.85 + 0.15 * frame.progress;
    }
  } else if (anim === "flip_unfold") {
    const deg = -68 * (1 - frame.progress);
    extra = ` perspective(950px) rotateX(${deg.toFixed(2)}deg)`;
  } else if (anim === "glitch_flicker") {
    if (frame.phase === "IN" && frame.rawU < 0.45) {
      const step = Math.floor(frame.rawU * 32);
      tx = ((step % 3) - 1) * 9 * (1 - frame.rawU * 2);
      ty = ((step % 2) === 0 ? -2 : 2) * (1 - frame.rawU * 2);
      opacity = step % 4 === 1 ? 0.35 : frame.opacity;
    }
  } else if (anim === "diagonal_sweep") {
    const inv = 1 - frame.progress;
    tx = -64 * inv;
    ty = 16 * inv;
    extra = ` skewX(${(-10 * inv).toFixed(2)}deg)`;
  } else if (anim === "cinema_fade") {
    sc = 0.97 + 0.03 * frame.progress;
  } else if (variant === "golden_ornamental") {
    ty = 18 * (1 - frame.progress);
    sc = 0.96 + 0.04 * frame.progress;
  } else if (variant === "bold_shadow") {
    ty = 24 * (1 - frame.cardReveal);
    sc = 0.92 + 0.08 * frame.cardReveal;
  } else if (anim === "anchor_unfold" || anim === "slide_wipe") {
    tx = -28 * (1 - frame.cardReveal);
  } else if (anim === "glass_rise") {
    ty = 28 * (1 - frame.progress);
  } else if (anim === "split_ribbon") {
    tx = -42 * (1 - frame.progress);
  }

  return {
    transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})${extra}`,
    opacity,
  };
}

export function LowerThird({
  config,
  theme,
  logos,
  bottomOffsetPx,
  sideMarginPx,
  serverOffsetMs,
  seekMs = null,
  zIndex = 10,
  forcePreview = false,
  isGhost = false,
  disableTransition = false,
}: LowerThirdProps) {
  const effectiveStyle = useMemo(
    () => resolveEffectiveStyle(theme, config.style),
    [theme, config.style]
  );

  const variant: LowerThirdLayoutVariant = config.layoutVariant ?? "berachah_card";

  const [isVisible, setIsVisible] = useState<boolean>(() => {
    const t = seekMs !== null ? seekMs : Date.now() + serverOffsetMs;
    return computeLowerThirdFrame(config, t).visible;
  });

  const rigRef = useRef<HTMLDivElement>(null);
  const spineRef = useRef<HTMLDivElement>(null);
  const splitBadgeRef = useRef<HTMLDivElement>(null);
  const cardShadowRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const box1Ref = useRef<HTMLDivElement>(null);
  const box2Ref = useRef<HTMLDivElement>(null);
  const shadowPlateRef = useRef<HTMLDivElement>(null);

  const shadowDepth = config.shadowDepthPx ?? 9;

  const applyFrame = useCallback(
    (frame: LowerThirdFrameState) => {
      const anim = config.animation;

      if (rigRef.current) {
        const rig = computeRigTransform(anim, variant, frame);
        rigRef.current.style.opacity = String(rig.opacity);
        rigRef.current.style.transform = rig.transform;
      }

      if (spineRef.current) {
        spineRef.current.style.transform = `scaleY(${Math.min(1, frame.progress * 1.15)})`;
      }

      if (splitBadgeRef.current) {
        const dy = anim === "kinetic_split" ? -14 * (1 - frame.badgeProgress) : 0;
        const dx = anim === "kinetic_split" ? 0 : -18 * (1 - frame.badgeProgress);
        splitBadgeRef.current.style.opacity = String(frame.badgeProgress);
        splitBadgeRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      }

      const isCurtain = anim === "curtain_reveal";
      const useClip =
        isCurtain ||
        anim === "anchor_unfold" ||
        anim === "slide_wipe" ||
        variant === "outline_frame" ||
        variant === "racing_cyber" ||
        variant === "diagonal_slash" ||
        variant === "live_callout" ||
        variant === "newspaper_headline" ||
        variant === "liquid_ribbon_tag";
      const revealFrac = clamp01(frame.cardReveal);
      const wiping = useClip && revealFrac < 0.999;

      if (cardShadowRef.current) {
        if (wiping) {
          cardShadowRef.current.style.left = isCurtain
            ? `${((1 - revealFrac) * 50).toFixed(2)}%`
            : "0px";
          cardShadowRef.current.style.width = `${(revealFrac * 100).toFixed(2)}%`;
          cardShadowRef.current.style.opacity = String(clamp01(revealFrac * 1.35));
        } else {
          cardShadowRef.current.style.left = "0px";
          cardShadowRef.current.style.width = "100%";
          cardShadowRef.current.style.opacity = "1";
        }
      }

      if (cardRef.current) {
        if (isCurtain && revealFrac < 0.999) {
          const sidePct = ((1 - revealFrac) * 50).toFixed(2);
          cardRef.current.style.clipPath = `inset(0 ${sidePct}% 0 ${sidePct}%)`;
        } else if (wiping) {
          const pct = ((1 - revealFrac) * 100).toFixed(2);
          cardRef.current.style.clipPath = `inset(0 ${pct}% 0 0)`;
        } else {
          cardRef.current.style.clipPath = "none";
        }
      }

      if (lineRef.current) {
        lineRef.current.style.transform = `scaleX(${Math.min(1, Math.max(0, frame.cardReveal))})`;
        lineRef.current.style.opacity = String(Math.min(1, frame.progress * 1.25));
      }

      if (box1Ref.current) {
        box1Ref.current.style.opacity = String(Math.min(1, frame.cardReveal * 1.4));
        const dy = anim === "kinetic_split" ? 16 * (1 - frame.cardReveal) : 0;
        const dx = anim === "kinetic_split" ? 0 : -36 * (1 - frame.cardReveal);
        box1Ref.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        box1Ref.current.style.clipPath = "none";
      }

      if (box2Ref.current) {
        box2Ref.current.style.opacity = String(Math.min(1, frame.textProgress * 1.3));
        const dy = anim === "kinetic_split" ? -14 * (1 - frame.textProgress) : 0;
        const dx = anim === "kinetic_split" ? 0 : -28 * (1 - frame.textProgress);
        box2Ref.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        box2Ref.current.style.clipPath = "none";
      }

      if (shadowPlateRef.current) {
        shadowPlateRef.current.style.opacity = String(frame.badgeProgress);
        const offset = shadowDepth * frame.cardReveal;
        const shift = -14 * (1 - frame.badgeProgress);
        shadowPlateRef.current.style.transform = `translate3d(${offset + shift}px, ${offset + Math.abs(shift) * 0.4}px, 0)`;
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

      if (logoRef.current) {
        const logoScale =
          config.logoEntrance === "pop_scale" || config.logoEntrance === "spin_settle"
            ? 0.65 + 0.35 * frame.logoProgress
            : 1;
        const logoRotate =
          config.logoEntrance === "spin_settle"
            ? -18 * (1 - Math.min(1, frame.logoProgress))
            : 0;
        logoRef.current.style.transform = `scale(${logoScale}) rotate(${logoRotate}deg)`;
        logoRef.current.style.opacity = String(Math.min(1, frame.logoProgress * 1.2));
      }

      if (textRef.current) {
        textRef.current.style.opacity = String(frame.textProgress);
        const tx = anim === "kinetic_split" ? 0 : -14 * (1 - frame.textProgress);
        const ty = anim === "kinetic_split" ? 18 * (1 - frame.textProgress) : 0;
        textRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      }
    },
    [config.animation, config.logoEntrance, effectiveStyle.enableSheen, shadowDepth, variant]
  );

  const STATIC_PREVIEW_FRAME: LowerThirdFrameState = {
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

  useLayoutEffect(() => {
    const t = seekMs !== null ? seekMs : Date.now() + serverOffsetMs;
    const frame = computeLowerThirdFrame(config, t);
    setIsVisible(frame.visible);
    if (frame.visible) {
      applyFrame(frame);
    } else if (forcePreview) {
      applyFrame(STATIC_PREVIEW_FRAME);
    }
  }, [config, seekMs, serverOffsetMs, forcePreview, applyFrame]);

  useEffect(() => {
    if (!isVisible) {
      if (forcePreview) {
        applyFrame(STATIC_PREVIEW_FRAME);
      }
      return;
    }
    const t0 = seekMs !== null ? seekMs : Date.now() + serverOffsetMs;
    const initial = computeLowerThirdFrame(config, t0);
    applyFrame(initial);

    if (seekMs !== null) return;

    const autoHideSec = config.trigger?.autoHideSec ?? 0;
    const needsAnim = initial.phase === "IN" || initial.phase === "OUT";
    if (!needsAnim && !(initial.phase === "DISPLAY" && autoHideSec > 0)) {
      return;
    }

    let rafId = 0;
    let holdTimer: number | null = null;
    let disposed = false;

    const runLoop = () => {
      if (disposed) return;
      const now = Date.now() + serverOffsetMs;
      const frame = computeLowerThirdFrame(config, now);
      if (!frame.visible) {
        setIsVisible(false);
        return;
      }
      applyFrame(frame);
      if (frame.phase === "IN" || frame.phase === "OUT") {
        rafId = requestAnimationFrame(runLoop);
      } else if (frame.phase === "DISPLAY" && autoHideSec > 0 && config.trigger) {
        const outStartMs = config.trigger.startedAtMs + 1150 + autoHideSec * 1000;
        const waitMs = Math.max(16, outStartMs - now);
        holdTimer = window.setTimeout(() => {
          if (!disposed) {
            rafId = requestAnimationFrame(runLoop);
          }
        }, waitMs);
      }
    };

    if (needsAnim) {
      rafId = requestAnimationFrame(runLoop);
    } else if (initial.phase === "DISPLAY" && autoHideSec > 0 && config.trigger) {
      const outStartMs = config.trigger.startedAtMs + 1150 + autoHideSec * 1000;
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
  }, [isVisible, forcePreview, config, seekMs, serverOffsetMs, applyFrame]);

  const activeItem =
    config.items.find(
      (i) => i.id === (config.trigger?.itemId || config.activeItemId)
    ) ?? config.items[0];

  if ((!isVisible && !forcePreview) || !activeItem) return null;

  const logoAsset =
    logos.find((l) => l.id === activeItem.logoId) ?? logos[0] ?? null;

  const baseFontStack = resolveFontStack(
    effectiveStyle.primaryFont,
    effectiveStyle.tamilFont
  );
  const nameFontStack = config.nameFontFamily?.trim()
    ? resolveFontStack(config.nameFontFamily, effectiveStyle.tamilFont)
    : baseFontStack;
  const roleFontStack = config.roleFontFamily?.trim()
    ? resolveFontStack(config.roleFontFamily, effectiveStyle.tamilFont)
    : baseFontStack;

  const bgGradient = `linear-gradient(135deg, ${hexToRgba(effectiveStyle.bgPrimary, effectiveStyle.bgOpacity)} 0%, ${hexToRgba(effectiveStyle.bgSecondary, effectiveStyle.bgOpacity)} 100%)`;
  const borderCss =
    effectiveStyle.borderWidthPx > 0 && effectiveStyle.borderOpacity > 0
      ? `${effectiveStyle.borderWidthPx}px solid ${hexToRgba(effectiveStyle.borderColor, effectiveStyle.borderOpacity)}`
      : "none";

  const anim = config.animation;
  const posStyle: React.CSSProperties = {
    position: "absolute",
    bottom: `${bottomOffsetPx - config.offsetY}px`,
    transition: disableTransition ? "none" : "bottom 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
    transform: `translate3d(${config.offsetX}px, 0, 0) scale(${config.scale})`,
    maxWidth:
      variant === "berachah_full_banner"
        ? "1920px"
        : variant === "golden_ornamental"
          ? "1180px"
          : "980px",
    contain: "layout style",
    zIndex,
    opacity: isGhost ? 0.65 : undefined,
  };

  if (variant === "berachah_full_banner") {
    posStyle.left = "0px";
    posStyle.right = "0px";
    posStyle.width = "1920px";
    posStyle.transform = `translate3d(${config.offsetX}px, 0, 0) scale(${config.scale})`;
    posStyle.transformOrigin = "bottom center";
  } else if (config.position === "bottom_left") {
    posStyle.left = `${sideMarginPx}px`;
    posStyle.transformOrigin = "bottom left";
  } else if (config.position === "bottom_right") {
    posStyle.right = `${sideMarginPx}px`;
    posStyle.transformOrigin = "bottom right";
  } else {
    posStyle.left = "50%";
    posStyle.transform = `translate3d(calc(-50% + ${config.offsetX}px), 0, 0) scale(${config.scale})`;
    posStyle.transformOrigin = "bottom center";
  }

  const showSpineEl = config.showSpine ?? true;
  const showBadgeEl = config.showBadge ?? true;
  const showSubLabelEl = config.showSubLabel ?? true;
  const showDividerEl = config.showDividerLine ?? true;
  const textAlign = config.textAlign ?? "left";
  const alignItems =
    textAlign === "center"
      ? "center"
      : textAlign === "right"
        ? "flex-end"
        : "flex-start";
  const padX = config.paddingX ?? 28;
  const padY = config.paddingY ?? 14;
  const logoRight = config.logoPosition === "right";
  const nameFs = config.nameFontSizePx ?? 34;
  const roleFs = config.roleFontSizePx ?? 20;
  const badgeFs = config.badgeFontSizePx ?? 12;
  const nameFw = config.nameFontWeight ?? 800;
  const roleFw = config.roleFontWeight ?? 600;
  const nameLs = config.nameLetterSpacingPx ?? 0;
  const roleLs = config.roleLetterSpacingPx ?? 0.3;
  const nameUpper = Boolean(config.nameUppercase);
  const roleUpper = Boolean(config.roleUppercase);
  const nameItalic = Boolean(config.nameItalic);
  const textGap = config.textGapPx ?? 3;
  const barWidth = config.accentBarWidthPx ?? 6;
  const badgeRadius = config.badgeRadiusPx ?? 999;

  const hasLogo = config.logoShape !== "none" && Boolean(logoAsset);
  const hasBadge = showBadgeEl && Boolean(activeItem.badgeText.trim());
  const hasSubLabel = showSubLabelEl && Boolean(activeItem.subLabel.trim());
  const hasRole = Boolean(activeItem.role.trim());
  const rolePlusSub = [activeItem.role.trim(), hasSubLabel ? activeItem.subLabel.trim() : ""]
    .filter(Boolean)
    .join(" • ");

  const nameStyle = (overrides?: React.CSSProperties): React.CSSProperties => ({
    fontFamily: nameFontStack,
    fontSize: `${nameFs}px`,
    fontWeight: nameFw,
    fontStyle: nameItalic ? "italic" : "normal",
    letterSpacing: `${nameLs}px`,
    textTransform: nameUpper ? "uppercase" : "none",
    lineHeight: 1.12,
    color: effectiveStyle.textPrimary,
    textShadow: effectiveStyle.textShadow ? "0 2px 10px rgba(0,0,0,0.75)" : "none",
    ...overrides,
  });

  const roleStyle = (overrides?: React.CSSProperties): React.CSSProperties => ({
    fontFamily: roleFontStack,
    fontSize: `${roleFs}px`,
    fontWeight: roleFw,
    letterSpacing: `${roleLs}px`,
    textTransform: roleUpper ? "uppercase" : "none",
    lineHeight: 1.24,
    color: effectiveStyle.textSecondary,
    textShadow: effectiveStyle.textShadow ? "0 1px 6px rgba(0,0,0,0.65)" : "none",
    ...overrides,
  });

  const badgePillStyle = (overrides?: React.CSSProperties): React.CSSProperties => ({
    display: "inline-block",
    padding: "3px 11px",
    borderRadius: `${badgeRadius}px`,
    backgroundColor: effectiveStyle.badgeBg,
    color: effectiveStyle.badgeText,
    fontFamily: baseFontStack,
    fontSize: `${badgeFs}px`,
    fontWeight: 800,
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    ...overrides,
  });

  const wrapCardShadow = (
    boxShadow: string,
    borderRadius: string,
    children: React.ReactNode,
    outerStyle?: React.CSSProperties
  ) => (
    <div style={{ position: "relative", display: "inline-block", ...outerStyle }}>
      <div
        ref={cardShadowRef}
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          width: "100%",
          borderRadius,
          boxShadow,
          pointerEvents: "none",
        }}
      />
      {children}
    </div>
  );

  const renderLogo = (customSizePx?: number, extraStyle?: React.CSSProperties) => {
    if (!hasLogo || !logoAsset) return null;
    const sz = customSizePx ?? config.logoSizePx;
    return (
      <div
        ref={logoRef}
        style={{
          position: "relative",
          flexShrink: 0,
          width: `${sz}px`,
          height: `${sz}px`,
          borderRadius: config.logoShape === "circle" ? "50%" : "14px",
          backgroundColor: "#ffffff",
          padding: "3px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          border: `2px solid ${hexToRgba(effectiveStyle.accentSecondary, 0.88)}`,
          boxShadow: config.logoGlow
            ? `0 0 22px ${hexToRgba(effectiveStyle.accentPrimary, 0.55)}, 0 6px 16px rgba(0,0,0,0.45)`
            : "0 6px 16px rgba(0,0,0,0.4)",
          willChange: "transform, opacity",
          ...extraStyle,
        }}
      >
        <img
          src={resolveBroadcastAssetUrl(logoAsset.url)}
          alt={logoAsset.name}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            borderRadius: config.logoShape === "circle" ? "50%" : "10px",
          }}
        />
      </div>
    );
  };

  // 1. MINIMAL SPLIT
  if (variant === "minimal_split") {
    const lineOrigin =
      textAlign === "center"
        ? "center"
        : textAlign === "right" || config.position === "bottom_right"
          ? "right"
          : "left";
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div
          ref={rigRef}
          style={{
            display: "inline-flex",
            flexDirection: logoRight ? "row-reverse" : "row",
            alignItems: "center",
            gap: "16px",
            padding: `${Math.max(6, Math.round(padY * 0.7))}px ${Math.max(14, Math.round(padX * 0.65))}px`,
            background: "linear-gradient(90deg, rgba(4,8,18,0.52) 0%, rgba(4,8,18,0.2) 82%, transparent 100%)",
            borderRadius: `${Math.min(16, effectiveStyle.borderRadiusPx)}px`,
            willChange: "transform, opacity",
          }}
        >
          {renderLogo(Math.max(44, Math.round(config.logoSizePx * 0.85)))}
          {showSpineEl && (
            <div
              ref={spineRef}
              style={{
                width: `${Math.max(2, Math.min(10, barWidth))}px`,
                height: `${Math.max(54, nameFs + roleFs + 18)}px`,
                borderRadius: "999px",
                background: `linear-gradient(180deg, ${effectiveStyle.accentSecondary}, ${effectiveStyle.accentPrimary})`,
                boxShadow: effectiveStyle.accentGlow
                  ? `0 0 14px ${hexToRgba(effectiveStyle.accentPrimary, 0.7)}`
                  : undefined,
                flexShrink: 0,
                willChange: "transform",
              }}
            />
          )}
          <div
            ref={textRef}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems,
              textAlign,
              gap: `${Math.max(3, textGap + 1)}px`,
              willChange: "transform, opacity",
            }}
          >
            {(hasBadge || hasSubLabel) && (
              <div
                ref={splitBadgeRef}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontFamily: baseFontStack,
                  fontSize: `${badgeFs}px`,
                  fontWeight: 800,
                  letterSpacing: "0.16em",
                  textTransform: "uppercase",
                  color: effectiveStyle.accentSecondary,
                  textShadow: "0 2px 8px rgba(0,0,0,0.85)",
                  willChange: "transform, opacity",
                }}
              >
                {hasBadge && <span>{activeItem.badgeText}</span>}
                {hasBadge && hasSubLabel && <span style={{ opacity: 0.55 }}>|</span>}
                {hasSubLabel && (
                  <span style={{ color: effectiveStyle.textSecondary, fontWeight: 600 }}>
                    {activeItem.subLabel}
                  </span>
                )}
              </div>
            )}
            <div style={nameStyle({ textShadow: "0 3px 14px rgba(0,0,0,0.9)" })}>{activeItem.name}</div>
            {showDividerEl && (
              <div
                ref={lineRef}
                style={{
                  width: "100%",
                  minWidth: "240px",
                  height: `${Math.max(2, Math.round(barWidth * 0.5))}px`,
                  borderRadius: "999px",
                  background: `linear-gradient(90deg, ${effectiveStyle.accentPrimary}, ${effectiveStyle.accentSecondary})`,
                  transformOrigin: lineOrigin,
                  boxShadow: effectiveStyle.accentGlow
                    ? `0 0 12px ${hexToRgba(effectiveStyle.accentSecondary, 0.55)}`
                    : undefined,
                  willChange: "transform, opacity",
                }}
              />
            )}
            {hasRole && <div style={roleStyle({ textShadow: "0 2px 10px rgba(0,0,0,0.9)" })}>{activeItem.role}</div>}
          </div>
        </div>
      </div>
    );
  }

  // 2. EDITORIAL STACKED BOXES
  if (variant === "editorial_boxes") {
    const useOverride = Boolean(config.style?.useCustomColors);
    const nameBoxBg = useOverride ? effectiveStyle.bgPrimary : "#f8fafc";
    const nameBoxFg = useOverride ? effectiveStyle.textPrimary : "#091326";
    const roleBoxBg = useOverride
      ? effectiveStyle.badgeBg
      : `linear-gradient(90deg, ${effectiveStyle.accentPrimary}, ${effectiveStyle.accentSecondary})`;
    const roleBoxFg = useOverride ? effectiveStyle.badgeText : "#ffffff";

    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div
          ref={rigRef}
          style={{
            display: "inline-flex",
            flexDirection: logoRight ? "row-reverse" : "row",
            alignItems: "center",
            gap: "14px",
            willChange: "transform, opacity",
          }}
        >
          {renderLogo(Math.max(52, config.logoSizePx))}
          <div style={{ display: "flex", flexDirection: "column", alignItems, gap: `${Math.max(3, textGap)}px` }}>
            {(hasBadge || hasSubLabel) && (
              <div
                ref={splitBadgeRef}
                style={badgePillStyle({
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  borderRadius: `${Math.min(badgeRadius, 8)}px`,
                  boxShadow: "0 8px 20px rgba(0,0,0,0.35)",
                  willChange: "transform, opacity",
                })}
              >
                {hasBadge && <span>{activeItem.badgeText}</span>}
                {hasBadge && hasSubLabel && <span>•</span>}
                {hasSubLabel && <span>{activeItem.subLabel}</span>}
              </div>
            )}
            <div
              ref={box1Ref}
              style={{
                padding: `${Math.max(8, Math.round(padY * 0.72))}px ${padX}px`,
                backgroundColor: nameBoxBg,
                borderRadius: `${Math.min(12, effectiveStyle.borderRadiusPx)}px`,
                borderLeft: `${barWidth}px solid ${effectiveStyle.accentPrimary}`,
                boxShadow: "0 14px 32px rgba(0,0,0,0.48)",
                willChange: "transform, opacity",
              }}
            >
              <div style={nameStyle({ color: nameBoxFg, textShadow: "none", textAlign })}>{activeItem.name}</div>
            </div>
            {hasRole && (
              <div
                ref={box2Ref}
                style={{
                  marginLeft: textAlign === "left" ? "16px" : 0,
                  marginRight: textAlign === "right" ? "16px" : 0,
                  padding: `${Math.max(5, Math.round(padY * 0.48))}px ${Math.max(16, Math.round(padX * 0.8))}px`,
                  background: roleBoxBg,
                  borderRadius: `${Math.min(12, effectiveStyle.borderRadiusPx)}px`,
                  boxShadow: "0 12px 26px rgba(0,0,0,0.42)",
                  willChange: "transform, opacity",
                }}
              >
                <div style={roleStyle({ color: roleBoxFg, textShadow: "none", textAlign })}>{activeItem.role}</div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. ANIMATED OUTLINE FRAME
  if (variant === "outline_frame") {
    const frameRadius = Math.max(8, effectiveStyle.borderRadiusPx);
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div ref={rigRef} style={{ position: "relative", paddingTop: hasBadge ? "12px" : 0, willChange: "transform, opacity" }}>
          {hasBadge && (
            <div
              ref={splitBadgeRef}
              style={badgePillStyle({
                position: "relative",
                zIndex: 2,
                marginLeft: "22px",
                marginBottom: "-12px",
                padding: "4px 14px",
                boxShadow: "0 6px 16px rgba(0,0,0,0.4)",
                willChange: "transform, opacity",
              })}
            >
              {activeItem.badgeText}
            </div>
          )}
          {wrapCardShadow(
            effectiveStyle.accentGlow
              ? `0 0 24px ${hexToRgba(effectiveStyle.accentPrimary, 0.35)}, inset 0 0 18px ${hexToRgba(effectiveStyle.accentSecondary, 0.14)}`
              : "0 16px 36px rgba(0,0,0,0.45)",
            `${frameRadius}px`,
            <div
              ref={cardRef}
              style={{
                position: "relative",
                display: "inline-flex",
                flexDirection: logoRight ? "row-reverse" : "row",
                alignItems: "center",
                gap: "16px",
                padding: `${padY + (hasBadge ? 4 : 0)}px ${padX}px ${padY}px ${padX}px`,
                borderRadius: `${frameRadius}px`,
                background: `linear-gradient(135deg, ${hexToRgba(effectiveStyle.bgPrimary, Math.min(effectiveStyle.bgOpacity, 0.58))}, ${hexToRgba(effectiveStyle.bgSecondary, Math.min(effectiveStyle.bgOpacity, 0.44))})`,
                border: `${Math.max(2, effectiveStyle.borderWidthPx + 1.5)}px solid ${effectiveStyle.accentSecondary}`,
                overflow: "hidden",
                willChange: "transform, opacity",
              }}
            >
              <div ref={sheenRef} className="broadcast-sheen-streak" style={{ display: "none" }} />
              {renderLogo()}
              <div ref={textRef} style={{ display: "flex", flexDirection: "column", alignItems, textAlign, gap: `${textGap}px`, willChange: "transform, opacity" }}>
                <div style={nameStyle()}>{activeItem.name}</div>
                {rolePlusSub && <div style={roleStyle()}>{rolePlusSub}</div>}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 4. RACING / DATA HUD
  if (variant === "racing_cyber") {
    const outerHudClip =
      "polygon(0 0, calc(100% - 20px) 0, 100% 20px, 100% 100%, 20px 100%, 0 calc(100% - 20px))";
    const innerHudClip =
      "polygon(0 0, calc(100% - 18px) 0, 100% 18px, 100% 100%, 18px 100%, 0 calc(100% - 18px))";
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div ref={rigRef} style={{ position: "relative", willChange: "transform, opacity" }}>
          {(hasBadge || hasSubLabel) && (
            <div
              ref={splitBadgeRef}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                marginBottom: "5px",
                padding: "3px 12px",
                background: hexToRgba(effectiveStyle.bgPrimary, 0.88),
                borderLeft: `3px solid ${effectiveStyle.accentSecondary}`,
                color: effectiveStyle.accentSecondary,
                fontFamily: baseFontStack,
                fontSize: `${badgeFs}px`,
                fontWeight: 800,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                willChange: "transform, opacity",
              }}
            >
              <span>// {activeItem.badgeText || activeItem.subLabel}</span>
            </div>
          )}
          <div ref={cardRef}>
            <div
              style={{
                padding: "2px",
                background: `linear-gradient(125deg, ${effectiveStyle.accentSecondary}, ${effectiveStyle.accentPrimary})`,
                clipPath: outerHudClip,
              }}
            >
              <div
                style={{
                  position: "relative",
                  display: "inline-flex",
                  flexDirection: logoRight ? "row-reverse" : "row",
                  alignItems: "center",
                  gap: "16px",
                  padding: `${padY}px ${padX + 6}px`,
                  background: bgGradient,
                  clipPath: innerHudClip,
                  overflow: "hidden",
                }}
              >
                <div ref={sheenRef} className="broadcast-sheen-streak" style={{ display: "none" }} />
                {renderLogo(Math.max(48, Math.round(config.logoSizePx * 0.92)), { borderRadius: "10px" })}
                <div ref={textRef} style={{ display: "flex", flexDirection: "column", alignItems, textAlign, gap: `${textGap}px`, willChange: "transform, opacity" }}>
                  <div style={nameStyle({ letterSpacing: `${Math.max(1, nameLs)}px`, textTransform: "uppercase" })}>{activeItem.name}</div>
                  {hasRole && <div style={roleStyle({ color: effectiveStyle.accentSecondary })}>{activeItem.role}</div>}
                  {showDividerEl && (
                    <div
                      ref={lineRef}
                      style={{
                        width: "100%",
                        height: "2px",
                        marginTop: "2px",
                        background: `linear-gradient(90deg, ${effectiveStyle.accentPrimary}, ${effectiveStyle.accentSecondary}, transparent)`,
                        transformOrigin: "left",
                        willChange: "transform, opacity",
                      }}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 5. DIAGONAL BROADCAST RIBBON
  if (variant === "diagonal_slash") {
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div ref={rigRef} style={{ display: "inline-flex", flexDirection: "column", alignItems, gap: "4px", willChange: "transform, opacity" }}>
          {(hasBadge || hasSubLabel) && (
            <div
              ref={splitBadgeRef}
              style={{
                marginLeft: "18px",
                padding: "4px 18px",
                backgroundColor: effectiveStyle.badgeBg,
                color: effectiveStyle.badgeText,
                transform: "skewX(-14deg)",
                boxShadow: "0 8px 20px rgba(0,0,0,0.38)",
                willChange: "transform, opacity",
              }}
            >
              <div style={{ transform: "skewX(14deg)", fontFamily: baseFontStack, fontSize: `${badgeFs}px`, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                {[activeItem.badgeText, hasSubLabel ? activeItem.subLabel : ""].filter(Boolean).join(" • ")}
              </div>
            </div>
          )}
          {wrapCardShadow(
            "0 18px 40px rgba(0,0,0,0.55)",
            "0px",
            <div
              ref={cardRef}
              style={{
                position: "relative",
                display: "inline-flex",
                alignItems: "stretch",
                background: bgGradient,
                borderBottom: `${Math.max(2, Math.round(barWidth * 0.7))}px solid ${effectiveStyle.accentPrimary}`,
                overflow: "hidden",
              }}
            >
              <div style={{ width: `${Math.max(6, barWidth * 1.8)}px`, background: `linear-gradient(180deg, ${effectiveStyle.accentSecondary}, ${effectiveStyle.accentPrimary})`, flexShrink: 0 }} />
              <div ref={sheenRef} className="broadcast-sheen-streak" style={{ display: "none" }} />
              <div style={{ transform: "skewX(14deg)", display: "inline-flex", flexDirection: logoRight ? "row-reverse" : "row", alignItems: "center", gap: "16px", padding: `${padY}px ${padX + 8}px` }}>
                {renderLogo(Math.max(48, Math.round(config.logoSizePx * 0.9)))}
                <div ref={textRef} style={{ display: "flex", flexDirection: "column", alignItems, textAlign, gap: `${textGap}px`, willChange: "transform, opacity" }}>
                  <div style={nameStyle()}>{activeItem.name}</div>
                  {hasRole && <div style={roleStyle({ color: effectiveStyle.accentSecondary })}>{activeItem.role}</div>}
                </div>
              </div>
            </div>,
            { transform: "skewX(-14deg)" }
          )}
        </div>
      </div>
    );
  }

  // 6. BOLD 3D OFFSET SHADOW BLOCK
  if (variant === "bold_shadow") {
    const rPx = Math.min(18, Math.max(4, effectiveStyle.borderRadiusPx));
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div ref={rigRef} style={{ position: "relative", display: "inline-block", paddingRight: `${shadowDepth + 2}px`, paddingBottom: `${shadowDepth + 2}px`, willChange: "transform, opacity" }}>
          <div
            ref={shadowPlateRef}
            style={{
              position: "absolute",
              inset: 0,
              right: `${shadowDepth + 2}px`,
              bottom: `${shadowDepth + 2}px`,
              borderRadius: `${rPx}px`,
              background: `linear-gradient(135deg, ${effectiveStyle.accentPrimary}, ${effectiveStyle.accentSecondary})`,
              willChange: "transform, opacity",
            }}
          />
          <div
            ref={cardRef}
            style={{
              position: "relative",
              display: "inline-flex",
              flexDirection: logoRight ? "row-reverse" : "row",
              alignItems: "center",
              gap: "16px",
              padding: `${padY}px ${padX}px`,
              borderRadius: `${rPx}px`,
              background: bgGradient,
              border: `2.5px solid ${effectiveStyle.accentSecondary}`,
              boxShadow: "0 14px 32px rgba(0,0,0,0.5)",
              overflow: "hidden",
            }}
          >
            <div ref={sheenRef} className="broadcast-sheen-streak" style={{ display: "none" }} />
            {renderLogo()}
            <div ref={textRef} style={{ display: "flex", flexDirection: "column", alignItems, textAlign, gap: `${textGap}px`, willChange: "transform, opacity" }}>
              {hasBadge && <span ref={splitBadgeRef} style={badgePillStyle({ borderRadius: `${Math.min(badgeRadius, 8)}px`, willChange: "transform, opacity" })}>{activeItem.badgeText}</span>}
              <div style={nameStyle({ fontSize: `${nameFs + 2}px`, textShadow: `3px 3px 0 ${hexToRgba(effectiveStyle.accentPrimary, 0.85)}` })}>{activeItem.name}</div>
              {rolePlusSub && <div style={roleStyle()}>{rolePlusSub}</div>}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 7. ROYAL GOLD ORNAMENTAL / LYRICS
  if (variant === "golden_ornamental") {
    const align = config.position === "bottom_center" ? "center" : textAlign;
    const flexAlign = align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start";
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div
          ref={rigRef}
          style={{
            position: "relative",
            display: "inline-flex",
            flexDirection: logoRight ? "row-reverse" : "row",
            alignItems: "center",
            gap: "18px",
            padding: `${padY + 2}px ${padX + 16}px`,
            borderRadius: "14px",
            background: `radial-gradient(ellipse at center, ${hexToRgba(effectiveStyle.bgPrimary, Math.min(effectiveStyle.bgOpacity, 0.86))} 0%, ${hexToRgba(effectiveStyle.bgSecondary, Math.min(effectiveStyle.bgOpacity, 0.46))} 72%, transparent 100%)`,
            willChange: "transform, opacity",
          }}
        >
          <div style={{ position: "absolute", top: 0, left: "10%", right: "10%", height: "1px", background: `linear-gradient(90deg, transparent, ${hexToRgba(effectiveStyle.accentSecondary, 0.55)}, transparent)` }} />
          <div style={{ position: "absolute", bottom: 0, left: "10%", right: "10%", height: "1px", background: `linear-gradient(90deg, transparent, ${hexToRgba(effectiveStyle.accentSecondary, 0.55)}, transparent)` }} />
          {renderLogo(Math.max(52, Math.round(config.logoSizePx * 0.92)))}
          <div ref={textRef} style={{ display: "flex", flexDirection: "column", alignItems: flexAlign, textAlign: align, gap: `${Math.max(4, textGap + 2)}px`, minWidth: "340px", willChange: "transform, opacity" }}>
            {(hasBadge || hasSubLabel) && (
              <div ref={splitBadgeRef} style={{ fontFamily: baseFontStack, fontSize: `${badgeFs}px`, fontWeight: 700, letterSpacing: "0.24em", textTransform: "uppercase", color: effectiveStyle.accentSecondary, textShadow: "0 2px 8px rgba(0,0,0,0.85)", willChange: "transform, opacity" }}>
                {[activeItem.badgeText, hasSubLabel ? activeItem.subLabel : ""].filter(Boolean).join("  ✦  ")}
              </div>
            )}
            <div style={nameStyle({ fontSize: `${nameFs + 2}px`, textAlign: align, textShadow: effectiveStyle.accentGlow ? `0 2px 16px rgba(0,0,0,0.9), 0 0 22px ${hexToRgba(effectiveStyle.accentSecondary, 0.35)}` : "0 2px 12px rgba(0,0,0,0.85)" })}>
              {activeItem.name}
            </div>
            {showDividerEl && (
              <div ref={lineRef} style={{ width: "100%", display: "flex", alignItems: "center", gap: "10px", transformOrigin: align === "center" ? "center" : align === "right" ? "right" : "left", willChange: "transform, opacity" }}>
                <div style={{ flex: 1, height: "1.5px", background: `linear-gradient(90deg, transparent, ${effectiveStyle.accentSecondary})` }} />
                <span style={{ color: effectiveStyle.accentSecondary, fontSize: "13px", lineHeight: 1 }}>✦</span>
                <div style={{ flex: 1, height: "1.5px", background: `linear-gradient(90deg, ${effectiveStyle.accentSecondary}, transparent)` }} />
              </div>
            )}
            {hasRole && <div style={roleStyle({ textAlign: align })}>{activeItem.role}</div>}
          </div>
        </div>
      </div>
    );
  }

  // 8. LIVE STREAM / MUSIC CALLOUT
  if (variant === "live_callout") {
    const pillRadius = Math.max(10, effectiveStyle.borderRadiusPx);
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div ref={rigRef} style={{ display: "inline-flex", alignItems: "center", willChange: "transform, opacity" }}>
          {wrapCardShadow(
            "0 18px 40px rgba(0,0,0,0.55)",
            `${pillRadius}px`,
            <div
              ref={cardRef}
              style={{
                position: "relative",
                display: "inline-flex",
                flexDirection: logoRight ? "row-reverse" : "row",
                alignItems: "stretch",
                borderRadius: `${pillRadius}px`,
                background: bgGradient,
                border: borderCss,
                overflow: "hidden",
              }}
            >
              <div ref={sheenRef} className="broadcast-sheen-streak" style={{ display: "none" }} />
              <div
                ref={splitBadgeRef}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  padding: `${padY}px ${Math.max(16, Math.round(padX * 0.72))}px`,
                  background: `linear-gradient(155deg, ${effectiveStyle.badgeBg}, ${effectiveStyle.accentPrimary})`,
                  color: effectiveStyle.badgeText,
                  flexShrink: 0,
                  willChange: "transform, opacity",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "flex-end", gap: "3px", height: "18px" }}>
                  <span className="lt-eq-bar-1" style={{ width: "3.5px", height: "16px", borderRadius: "2px", backgroundColor: effectiveStyle.badgeText }} />
                  <span className="lt-eq-bar-2" style={{ width: "3.5px", height: "18px", borderRadius: "2px", backgroundColor: effectiveStyle.badgeText }} />
                  <span className="lt-eq-bar-3" style={{ width: "3.5px", height: "13px", borderRadius: "2px", backgroundColor: effectiveStyle.badgeText }} />
                </span>
                {hasBadge && (
                  <span style={{ fontFamily: baseFontStack, fontSize: `${Math.max(12, badgeFs + 1)}px`, fontWeight: 900, letterSpacing: "0.1em", textTransform: "uppercase", whiteSpace: "nowrap" }}>
                    {activeItem.badgeText}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", flexDirection: logoRight ? "row-reverse" : "row", alignItems: "center", gap: "14px", padding: `${padY}px ${padX}px` }}>
                {renderLogo(Math.max(42, Math.round(config.logoSizePx * 0.78)))}
                <div ref={textRef} style={{ display: "flex", flexDirection: "column", alignItems, textAlign, gap: `${textGap}px`, willChange: "transform, opacity" }}>
                  <div style={nameStyle()}>{activeItem.name}</div>
                  {rolePlusSub && <div style={roleStyle()}>{rolePlusSub}</div>}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 9. FLOATING GLASS PILL CAPSULE (Mixkit Pill #310)
  if (variant === "glass_pill_capsule") {
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div ref={rigRef} style={{ willChange: "transform, opacity" }}>
          {wrapCardShadow(
            effectiveStyle.accentGlow
              ? `0 18px 42px rgba(0,0,0,0.52), 0 0 26px ${hexToRgba(effectiveStyle.accentPrimary, 0.28)}`
              : "0 18px 40px rgba(0,0,0,0.5)",
            "999px",
            <div
              ref={cardRef}
              style={{
                position: "relative",
                display: "inline-flex",
                flexDirection: logoRight ? "row-reverse" : "row",
                alignItems: "center",
                gap: "16px",
                padding: `${Math.max(10, padY - 2)}px ${padX + 8}px ${Math.max(10, padY - 2)}px ${logoRight ? padX + 8 : 12}px`,
                borderRadius: "999px",
                background: bgGradient,
                backdropFilter: effectiveStyle.backdropBlurPx > 0 ? `blur(${effectiveStyle.backdropBlurPx}px)` : undefined,
                border: `2px solid ${hexToRgba(effectiveStyle.accentSecondary, 0.72)}`,
                overflow: "hidden",
              }}
            >
              <div ref={sheenRef} className="broadcast-sheen-streak" style={{ display: "none" }} />
              {renderLogo(Math.max(54, config.logoSizePx), { borderRadius: "50%" })}
              <div ref={textRef} style={{ display: "flex", flexDirection: "column", alignItems, textAlign, gap: `${textGap}px`, willChange: "transform, opacity" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <div style={nameStyle()}>{activeItem.name}</div>
                  {hasBadge && <span ref={splitBadgeRef} style={badgePillStyle({ willChange: "transform, opacity" })}>{activeItem.badgeText}</span>}
                </div>
                {rolePlusSub && <div style={roleStyle()}>{rolePlusSub}</div>}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 10. NEWSPAPER / TABLOID MASTHEAD (Mixkit Newspaper #333)
  if (variant === "newspaper_headline") {
    const useOverride = Boolean(config.style?.useCustomColors);
    const paperBg = useOverride ? bgGradient : "#f8fafc";
    const inkFg = useOverride ? effectiveStyle.textPrimary : "#091326";
    const subFg = useOverride ? effectiveStyle.textSecondary : "#334155";
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div ref={rigRef} style={{ willChange: "transform, opacity" }}>
          {wrapCardShadow(
            "0 18px 40px rgba(0,0,0,0.48)",
            `${Math.min(4, effectiveStyle.borderRadiusPx)}px`,
            <div
              ref={cardRef}
              style={{
                position: "relative",
                display: "inline-flex",
                flexDirection: logoRight ? "row-reverse" : "row",
                alignItems: "center",
                gap: "16px",
                padding: `${padY}px ${padX}px`,
                background: paperBg,
                borderTop: `${Math.max(4, barWidth)}px solid ${effectiveStyle.accentPrimary}`,
                borderBottom: `3px solid ${inkFg}`,
                borderRadius: `${Math.min(4, effectiveStyle.borderRadiusPx)}px`,
                overflow: "hidden",
              }}
            >
              {renderLogo(Math.max(48, Math.round(config.logoSizePx * 0.88)))}
              <div ref={textRef} style={{ display: "flex", flexDirection: "column", alignItems, textAlign, gap: `${Math.max(3, textGap)}px`, willChange: "transform, opacity" }}>
                {(hasBadge || hasSubLabel) && (
                  <div ref={splitBadgeRef} style={{ display: "flex", alignItems: "center", gap: "8px", willChange: "transform, opacity" }}>
                    {hasBadge && <span style={badgePillStyle({ borderRadius: "2px" })}>{activeItem.badgeText}</span>}
                    {hasSubLabel && <span style={{ fontFamily: baseFontStack, fontSize: `${badgeFs}px`, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: effectiveStyle.accentPrimary }}>{activeItem.subLabel}</span>}
                  </div>
                )}
                <div style={nameStyle({ color: inkFg, textShadow: "none", textTransform: "uppercase", letterSpacing: `${Math.max(0.5, nameLs)}px` })}>{activeItem.name}</div>
                {showDividerEl && <div ref={lineRef} style={{ width: "100%", height: "1.5px", backgroundColor: hexToRgba(inkFg, 0.22), transformOrigin: "left" }} />}
                {hasRole && <div style={roleStyle({ color: subFg, textShadow: "none" })}>{activeItem.role}</div>}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 11. SIDEBAR STEPPED DRAWER (Mixkit Sidebar #282 / Two Steps #281)
  if (variant === "sidebar_drawer") {
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div
          ref={rigRef}
          style={{
            display: "inline-flex",
            flexDirection: logoRight ? "row-reverse" : "row",
            alignItems: "stretch",
            gap: "12px",
            willChange: "transform, opacity",
          }}
        >
          {renderLogo(Math.max(54, config.logoSizePx))}
          <div
            ref={spineRef}
            style={{
              width: `${Math.max(4, barWidth)}px`,
              borderRadius: "4px",
              background: `linear-gradient(180deg, ${effectiveStyle.accentSecondary}, ${effectiveStyle.accentPrimary})`,
              boxShadow: effectiveStyle.accentGlow ? `0 0 16px ${hexToRgba(effectiveStyle.accentPrimary, 0.7)}` : undefined,
              flexShrink: 0,
              willChange: "transform",
            }}
          />
          <div style={{ display: "flex", flexDirection: "column", alignItems, gap: "5px" }}>
            {hasBadge && (
              <div ref={splitBadgeRef} style={badgePillStyle({ borderRadius: `${Math.min(badgeRadius, 6)}px`, willChange: "transform, opacity" })}>
                {activeItem.badgeText}
              </div>
            )}
            <div
              ref={box1Ref}
              style={{
                padding: `${Math.max(8, Math.round(padY * 0.7))}px ${padX}px`,
                background: bgGradient,
                border: borderCss,
                borderRadius: `${Math.min(12, effectiveStyle.borderRadiusPx)}px`,
                boxShadow: "0 14px 32px rgba(0,0,0,0.48)",
                willChange: "transform, opacity",
              }}
            >
              <div style={nameStyle()}>{activeItem.name}</div>
            </div>
            {rolePlusSub && (
              <div
                ref={box2Ref}
                style={{
                  padding: `${Math.max(5, Math.round(padY * 0.45))}px ${Math.max(16, Math.round(padX * 0.85))}px`,
                  background: hexToRgba(effectiveStyle.bgSecondary, Math.min(1, effectiveStyle.bgOpacity + 0.05)),
                  borderLeft: `3px solid ${effectiveStyle.accentSecondary}`,
                  borderRadius: `${Math.min(10, effectiveStyle.borderRadiusPx)}px`,
                  boxShadow: "0 10px 24px rgba(0,0,0,0.4)",
                  willChange: "transform, opacity",
                }}
              >
                <div style={roleStyle({ color: effectiveStyle.accentSecondary })}>{rolePlusSub}</div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 12. LAYERED RIBBON & CORNER TAG (Mixkit Layered Banner #489)
  if (variant === "liquid_ribbon_tag") {
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div ref={rigRef} style={{ position: "relative", paddingTop: hasBadge ? "16px" : 0, willChange: "transform, opacity" }}>
          {hasBadge && (
            <div
              ref={splitBadgeRef}
              style={badgePillStyle({
                position: "relative",
                zIndex: 2,
                marginLeft: "14px",
                marginBottom: "-10px",
                padding: "5px 16px",
                borderRadius: `${Math.min(badgeRadius, 8)}px`,
                boxShadow: "0 8px 20px rgba(0,0,0,0.42)",
                willChange: "transform, opacity",
              })}
            >
              {[activeItem.badgeText, hasSubLabel ? activeItem.subLabel : ""].filter(Boolean).join(" • ")}
            </div>
          )}
          {wrapCardShadow(
            effectiveStyle.accentGlow
              ? `0 20px 44px rgba(0,0,0,0.55), 0 0 24px ${hexToRgba(effectiveStyle.accentPrimary, 0.25)}`
              : "0 20px 44px rgba(0,0,0,0.52)",
            `${effectiveStyle.borderRadiusPx}px`,
            <div
              ref={cardRef}
              style={{
                position: "relative",
                display: "inline-flex",
                flexDirection: logoRight ? "row-reverse" : "row",
                alignItems: "center",
                gap: "16px",
                padding: `${padY + 6}px ${padX + 4}px ${padY}px`,
                borderRadius: `${effectiveStyle.borderRadiusPx}px`,
                background: bgGradient,
                border: borderCss,
                borderBottom: `${Math.max(3, barWidth)}px solid ${effectiveStyle.accentPrimary}`,
                overflow: "hidden",
              }}
            >
              <div ref={sheenRef} className="broadcast-sheen-streak" style={{ display: "none" }} />
              {renderLogo()}
              <div ref={textRef} style={{ display: "flex", flexDirection: "column", alignItems, textAlign, gap: `${textGap}px`, willChange: "transform, opacity" }}>
                <div style={nameStyle()}>{activeItem.name}</div>
                {hasRole && <div style={roleStyle()}>{activeItem.role}</div>}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 14. FULL-WIDTH CENTER-LOGO BROADCAST BANNER
  if (variant === "berachah_full_banner") {
    return (
      <div data-obs-source="lowerThird" style={posStyle}>
        <div ref={rigRef} style={{ width: "100%", willChange: "transform, opacity" }}>
          <div
            ref={cardRef}
            style={{
              position: "relative",
              width: "100%",
              display: "grid",
              gridTemplateColumns: "1fr auto 1fr",
              alignItems: "center",
              gap: "42px",
              padding: `${padY}px ${padX}px`,
              borderRadius: `${effectiveStyle.borderRadiusPx}px`,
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

            {/* Left Headline */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                minWidth: 0,
              }}
            >
              {hasBadge && (
                <div style={{ marginBottom: "8px" }}>
                  <span style={badgePillStyle()}>{activeItem.badgeText}</span>
                </div>
              )}
              <div style={nameStyle({ lineHeight: 1.08 })}>{activeItem.name}</div>
            </div>

            {/* Center Emblem */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
              {renderLogo(config.logoSizePx, { padding: "2px", boxShadow: "none" })}
            </div>

            {/* Right Contact / Sub-block */}
            <div
              ref={textRef}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                gap: `${textGap}px`,
                minWidth: 0,
                willChange: "transform, opacity",
              }}
            >
              {hasRole && (
                <div style={roleStyle({ lineHeight: 1.12 })}>{activeItem.role}</div>
              )}
              {hasSubLabel && (
                <div
                  style={nameStyle({
                    fontSize: `${Math.max(22, badgeFs)}px`,
                    fontWeight: 800,
                    letterSpacing: "0.02em",
                    lineHeight: 1.1,
                    fontVariantNumeric: "tabular-nums",
                  })}
                >
                  {activeItem.subLabel}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 0. BERACHAH BROADCAST CARD (Original Default — Preserved)
  return (
    <div data-obs-source="lowerThird" style={posStyle}>
      <div ref={rigRef} style={{ display: "inline-flex", alignItems: "center", gap: "12px", willChange: "transform, opacity" }}>
        {showSpineEl && anim === "anchor_unfold" && (
          <div
            ref={spineRef}
            style={{
              width: `${barWidth}px`,
              height: `${Math.max(72, config.logoSizePx + padY)}px`,
              borderRadius: "999px",
              background: `linear-gradient(180deg, ${effectiveStyle.accentSecondary} 0%, ${effectiveStyle.accentPrimary} 100%)`,
              boxShadow: effectiveStyle.accentGlow ? `0 0 18px ${hexToRgba(effectiveStyle.accentPrimary, 0.72)}` : undefined,
              flexShrink: 0,
              willChange: "transform",
            }}
          />
        )}
        <div style={{ position: "relative" }}>
          {anim === "split_ribbon" && hasBadge && (
            <div ref={splitBadgeRef} style={badgePillStyle({ marginBottom: "6px", padding: "4px 14px", boxShadow: "0 8px 18px rgba(0,0,0,0.35)", willChange: "transform, opacity" })}>
              {activeItem.badgeText}
            </div>
          )}
          <div style={{ position: "relative", display: "inline-block" }}>
            <div
              ref={cardShadowRef}
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width: "100%",
                borderRadius: `${effectiveStyle.borderRadiusPx}px`,
                boxShadow: effectiveStyle.accentGlow
                  ? `0 20px 46px rgba(0,0,0,0.58), 0 0 28px ${hexToRgba(effectiveStyle.accentPrimary, 0.22)}`
                  : "0 20px 44px rgba(0,0,0,0.52)",
                pointerEvents: "none",
              }}
            />
            <div
              ref={cardRef}
              style={{
                position: "relative",
                display: "inline-flex",
                flexDirection: logoRight ? "row-reverse" : "row",
                alignItems: "center",
                gap: "18px",
                padding: `${padY}px ${padX}px ${padY}px ${logoRight ? padX : Math.max(14, Math.round(padX * 0.65))}px`,
                borderRadius: `${effectiveStyle.borderRadiusPx}px`,
                background: bgGradient,
                backdropFilter: effectiveStyle.backdropBlurPx > 0 ? `blur(${effectiveStyle.backdropBlurPx}px)` : undefined,
                WebkitBackdropFilter: effectiveStyle.backdropBlurPx > 0 ? `blur(${effectiveStyle.backdropBlurPx}px)` : undefined,
                border: borderCss,
                borderLeft: anim === "slide_wipe" ? `${Math.max(4, barWidth)}px solid ${effectiveStyle.accentPrimary}` : borderCss,
                borderTop: anim === "glass_rise" ? `3px solid ${effectiveStyle.accentSecondary}` : borderCss,
                overflow: "hidden",
                transform: "translateZ(0)",
              }}
            >
              <div ref={sheenRef} className="broadcast-sheen-streak" style={{ display: "none" }} />
              {renderLogo()}
              <div ref={textRef} style={{ display: "flex", flexDirection: "column", alignItems, textAlign, gap: `${textGap}px`, minWidth: 0, willChange: "transform, opacity" }}>
                {anim !== "split_ribbon" && (hasBadge || hasSubLabel) && (
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "2px" }}>
                    {hasBadge && <span style={badgePillStyle()}>{activeItem.badgeText}</span>}
                    {hasSubLabel && (
                      <span style={{ fontFamily: baseFontStack, fontSize: `${Math.max(11, badgeFs + 1)}px`, fontWeight: 600, color: effectiveStyle.accentSecondary, letterSpacing: "0.04em" }}>
                        {activeItem.subLabel}
                      </span>
                    )}
                  </div>
                )}
                <div style={nameStyle()}>{activeItem.name}</div>
                {hasRole && <div style={roleStyle()}>{activeItem.role}</div>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
