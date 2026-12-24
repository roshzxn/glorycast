import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hexToRgba, resolveFontStack } from "../lib/colors";
import { resolveEffectiveStyle } from "../shared/presets";
import type { OverlayThemeStyle, TickerConfig } from "../shared/types";

interface BottomTickerProps {
  ticker: TickerConfig;
  theme: OverlayThemeStyle;
  logoUrl: string;
  seekMs?: number | null;
  zIndex?: number;
  forcePreview?: boolean;
  isGhost?: boolean;
  disableTransition?: boolean;
}

const SEPARATOR_MAP = {
  cross: "✝",
  dot: "•",
  diamond: "◆",
  bar: "|",
} as const;

export function BottomTicker({
  ticker,
  theme,
  logoUrl,
  seekMs = null,
  zIndex = 30,
  forcePreview = false,
  isGhost = false,
  disableTransition = false,
}: BottomTickerProps) {
  const enabledItems = useMemo(() => {
    const active = ticker.items.filter((i) => i.enabled && i.text.trim().length > 0);
    if (active.length === 0 && forcePreview) {
      return [
        {
          id: "__ghost_preview",
          label: "Preview",
          text: "Berachah Live Ticker Preview — Add or enable items in Bottom Ticker",
          enabled: true,
        },
      ];
    }
    return active;
  }, [ticker.items, forcePreview]);
  const shouldShow = (ticker.visible || forcePreview) && enabledItems.length > 0;

  const [mounted, setMounted] = useState(shouldShow);
  const [exiting, setExiting] = useState(false);
  const [repeatCount, setRepeatCount] = useState(3);
  const [unitWidth, setUnitWidth] = useState(0);

  const unitTrackRef = useRef<HTMLDivElement>(null);
  const marqueeRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<Animation | null>(null);
  const baseSpeedRef = useRef<number>(Math.max(20, ticker.speedPxPerSec));
  const durationRef = useRef<number>(0);

  const effectiveStyle = useMemo(
    () => resolveEffectiveStyle(theme, ticker.style),
    [theme, ticker.style]
  );

  useEffect(() => {
    if (shouldShow) {
      setMounted(true);
      setExiting(false);
      return;
    }
    if (mounted) {
      setExiting(true);
      const timer = window.setTimeout(() => {
        animRef.current?.cancel();
        animRef.current = null;
        setMounted(false);
        setExiting(false);
      }, 380);
      return () => window.clearTimeout(timer);
    }
  }, [shouldShow, mounted]);

  const measureUnit = useCallback(() => {
    const unitEl = unitTrackRef.current;
    if (!unitEl) return;
    const w = Math.max(unitEl.scrollWidth, unitEl.offsetWidth);
    if (w > 10) {
      setUnitWidth((prev) => (prev === w ? prev : w));
      const needed = Math.min(20, Math.max(2, Math.ceil((1920 + w) / Math.max(80, w))));
      setRepeatCount((prev) => (prev === needed ? prev : needed));
    }
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const unitEl = unitTrackRef.current;
    if (!unitEl) return;

    measureUnit();
    let cancelled = false;
    document.fonts?.ready?.then(() => {
      if (!cancelled) measureUnit();
    });

    const ro = new ResizeObserver(measureUnit);
    ro.observe(unitEl);
    return () => {
      cancelled = true;
      ro.disconnect();
    };
  }, [
    mounted,
    measureUnit,
    enabledItems,
    ticker.fontSizePx,
    ticker.fontWeight,
    ticker.itemGapPx,
    ticker.uppercase,
    ticker.separator,
    effectiveStyle.primaryFont,
    effectiveStyle.tamilFont,
  ]);

  // Create/update GPU compositor-thread WAAPI animation when unitWidth changes
  useEffect(() => {
    if (!mounted || unitWidth <= 10 || !marqueeRef.current) return;
    const marqueeEl = marqueeRef.current;

    let prevProgress = 0;
    if (animRef.current && durationRef.current > 0) {
      const curT = Number(animRef.current.currentTime ?? 0);
      prevProgress =
        (((curT % durationRef.current) + durationRef.current) %
          durationRef.current) /
        durationRef.current;
    }

    animRef.current?.cancel();

    const baseSpeed = Math.max(20, ticker.speedPxPerSec);
    baseSpeedRef.current = baseSpeed;
    const durationMs = (unitWidth / baseSpeed) * 1000;
    durationRef.current = durationMs;

    const anim = marqueeEl.animate(
      [
        { transform: "translate3d(0px, 0, 0)" },
        { transform: `translate3d(${-unitWidth}px, 0, 0)` },
      ],
      {
        duration: durationMs,
        iterations: Infinity,
        easing: "linear",
      }
    );
    anim.currentTime = prevProgress * durationMs;
    if (ticker.pauseScroll || seekMs !== null) {
      anim.pause();
    }
    animRef.current = anim;

    return () => {
      anim.cancel();
      if (animRef.current === anim) {
        animRef.current = null;
      }
    };
    // Intentionally recreate WAAPI keyframes only when track width or mount changes;
    // speedPxPerSec and pauseScroll are updated seamlessly on the live Animation below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, unitWidth]);

  // Adjust speed & pause state smoothly without recreating or jumping the animation
  useEffect(() => {
    const anim = animRef.current;
    if (!anim) return;
    const targetRate = Math.max(20, ticker.speedPxPerSec) / Math.max(20, baseSpeedRef.current);
    anim.playbackRate = targetRate;
    if (seekMs !== null) {
      anim.pause();
      if (durationRef.current > 0) {
        anim.currentTime = Math.max(0, seekMs) % durationRef.current;
      }
      return;
    }
    if (ticker.pauseScroll) {
      anim.pause();
    } else if (anim.playState !== "running") {
      anim.play();
    }
  }, [ticker.speedPxPerSec, ticker.pauseScroll, seekMs]);

  if (!mounted) return null;

  const fontStack = resolveFontStack(
    effectiveStyle.primaryFont,
    effectiveStyle.tamilFont
  );
  const bgGradient = `linear-gradient(115deg, ${hexToRgba(effectiveStyle.bgPrimary, effectiveStyle.bgOpacity)} 0%, ${hexToRgba(effectiveStyle.bgSecondary, effectiveStyle.bgOpacity)} 100%)`;
  const borderCss =
    effectiveStyle.borderWidthPx > 0 && effectiveStyle.borderOpacity > 0
      ? `${effectiveStyle.borderWidthPx}px solid ${hexToRgba(effectiveStyle.borderColor, effectiveStyle.borderOpacity)}`
      : "none";
  const animClass = exiting
    ? `ticker-exit-${ticker.entranceAnim}`
    : `ticker-enter-${ticker.entranceAnim}`;

  const sepGlyph = SEPARATOR_MAP[ticker.separator] ?? "•";
  const gapPx = ticker.itemGapPx ?? 28;
  const fadePx = ticker.edgeFadePx ?? 28;

  const renderTrackItems = (keyPrefix: string) =>
    enabledItems.map((item) => (
      <span
        key={`${keyPrefix}-${item.id}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: `${gapPx}px`,
          paddingRight: `${gapPx}px`,
          flexShrink: 0,
        }}
      >
        <span>{ticker.uppercase ? item.text.toUpperCase() : item.text}</span>
        <span
          style={{
            color: effectiveStyle.accentSecondary,
            fontSize: "0.78em",
            opacity: 0.9,
          }}
        >
          {sepGlyph}
        </span>
      </span>
    ));

  const extraCopies = Array.from({ length: Math.max(1, repeatCount - 1) }, (_, i) => i);
  const maskExpr =
    fadePx > 0
      ? `linear-gradient(90deg, transparent 0%, #000 ${fadePx}px, #000 calc(100% - ${fadePx}px), transparent 100%)`
      : "none";

  return (
    <div
      data-obs-source="ticker"
      style={{
        position: "absolute",
        left: `${ticker.horizontalMarginPx}px`,
        right: `${ticker.horizontalMarginPx}px`,
        bottom: `${ticker.bottomOffsetPx}px`,
        height: `${ticker.heightPx}px`,
        transform: `translate3d(${ticker.offsetX ?? 0}px, 0, 0) scale(${ticker.scale ?? 1})`,
        transformOrigin: "center bottom",
        zIndex,
        opacity: isGhost ? 0.65 : 1,
        transition: disableTransition
          ? "none"
          : "bottom 0.35s cubic-bezier(0.16, 1, 0.3, 1), left 0.2s ease, right 0.2s ease",
      }}
    >
      <div
        className={animClass}
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          borderRadius: `${ticker.horizontalMarginPx === 0 ? 0 : effectiveStyle.borderRadiusPx}px`,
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
          borderTop: `3px solid ${effectiveStyle.accentPrimary}`,
          boxShadow: effectiveStyle.accentGlow
            ? `0 14px 36px rgba(0,0,0,0.55), 0 0 22px ${hexToRgba(effectiveStyle.accentPrimary, 0.2)}`
            : "0 14px 34px rgba(0,0,0,0.5)",
          overflow: "hidden",
          contain: "layout style paint",
          transform: "translateZ(0)",
        }}
      >
      {ticker.showBadge && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            height: "100%",
            padding: "0 22px 0 18px",
            background: `linear-gradient(135deg, ${effectiveStyle.badgeBg} 0%, ${hexToRgba(effectiveStyle.accentPrimary, 0.88)} 100%)`,
            color: effectiveStyle.badgeText,
            fontFamily: fontStack,
            fontWeight: 800,
            fontSize: `${Math.max(14, Math.round(ticker.fontSizePx * 0.68))}px`,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            flexShrink: 0,
            position: "relative",
            zIndex: 2,
            boxShadow: "6px 0 20px rgba(0,0,0,0.28)",
          }}
        >
          {ticker.showLogoInBadge && logoUrl && (
            <img
              src={logoUrl}
              alt="Logo"
              style={{
                width: `${Math.max(28, ticker.heightPx - 20)}px`,
                height: `${Math.max(28, ticker.heightPx - 20)}px`,
                borderRadius: "50%",
                backgroundColor: "#ffffff",
                objectFit: "cover",
                padding: "1px",
                boxShadow: "0 2px 8px rgba(0,0,0,0.35)",
              }}
            />
          )}
          {ticker.liveDotPulse && (
            <span
              className="ticker-live-dot"
              style={{
                width: "10px",
                height: "10px",
                borderRadius: "50%",
                backgroundColor: "#ffffff",
                boxShadow: "0 0 10px rgba(255,255,255,0.9)",
                flexShrink: 0,
              }}
            />
          )}
          <span>{ticker.badgeText || "LIVE"}</span>
        </div>
      )}

      <div
        style={{
          flex: 1,
          minWidth: 0,
          height: "100%",
          display: "flex",
          alignItems: "center",
          overflow: "hidden",
          position: "relative",
          paddingLeft: "18px",
          WebkitMaskImage: maskExpr,
          maskImage: maskExpr,
        }}
      >
        <div
          ref={marqueeRef}
          style={{
            display: "inline-flex",
            alignItems: "center",
            whiteSpace: "nowrap",
            willChange: "transform",
            backfaceVisibility: "hidden",
            fontFamily: fontStack,
            fontSize: `${ticker.fontSizePx}px`,
            fontWeight: ticker.fontWeight ?? 600,
            color: effectiveStyle.textPrimary,
            textShadow: effectiveStyle.textShadow
              ? "0 2px 8px rgba(0,0,0,0.72)"
              : "none",
          }}
        >
          <div
            ref={unitTrackRef}
            data-ticker-unit="true"
            style={{ display: "inline-flex", alignItems: "center", flexShrink: 0 }}
          >
            {renderTrackItems("unit")}
          </div>
          {extraCopies.map((idx) => (
            <div
              key={idx}
              style={{ display: "inline-flex", alignItems: "center", flexShrink: 0 }}
              aria-hidden="true"
            >
              {renderTrackItems(`dup-${idx}`)}
            </div>
          ))}
        </div>
      </div>
      </div>
    </div>
  );
}
