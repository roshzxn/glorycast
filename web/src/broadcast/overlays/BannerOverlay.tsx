import { useEffect, useMemo, useState } from "react";
import { resolveBroadcastAssetUrl } from "../lib/api";
import { hexToRgba, resolveFontStack } from "../lib/colors";
import { createInitialBannerConfig, resolveEffectiveStyle } from "../shared/presets";
import type {
  BannerConfig,
  LogoAsset,
  OverlayThemeStyle,
} from "../shared/types";

interface BannerOverlayProps {
  banner?: BannerConfig;
  theme: OverlayThemeStyle;
  logos: LogoAsset[];
  zIndex?: number;
  forcePreview?: boolean;
  isGhost?: boolean;
  disableTransition?: boolean;
}

export function BannerOverlay({
  banner: rawBanner,
  theme,
  logos,
  zIndex = 40,
  forcePreview = false,
  isGhost = false,
  disableTransition = false,
}: BannerOverlayProps) {
  const banner = rawBanner ?? createInitialBannerConfig();
  const activeItem =
    banner.items.find((i) => i.id === banner.activeItemId) ?? banner.items[0];
  const shouldShow = (banner.visible || forcePreview) && Boolean(activeItem);

  const [mounted, setMounted] = useState(shouldShow);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (shouldShow) {
      setMounted(true);
      setExiting(false);
      return;
    }
    if (mounted) {
      setExiting(true);
      const timer = window.setTimeout(() => {
        setMounted(false);
        setExiting(false);
      }, 360);
      return () => window.clearTimeout(timer);
    }
  }, [shouldShow, mounted]);

  const effectiveStyle = useMemo(
    () => resolveEffectiveStyle(theme, banner.style),
    [theme, banner.style]
  );

  if (!mounted || !activeItem) return null;

  const logoAsset =
    logos.find((l) => l.id === activeItem.logoId) ?? logos[0] ?? null;

  const fontStack = resolveFontStack(
    effectiveStyle.primaryFont,
    effectiveStyle.tamilFont
  );

  const bgGradient = `linear-gradient(135deg, ${hexToRgba(
    effectiveStyle.bgPrimary,
    effectiveStyle.bgOpacity
  )} 0%, ${hexToRgba(effectiveStyle.bgSecondary, effectiveStyle.bgOpacity)} 100%)`;

  const hasBorder =
    effectiveStyle.borderWidthPx > 0 && effectiveStyle.borderOpacity > 0;
  const borderColor = hexToRgba(
    effectiveStyle.borderColor,
    effectiveStyle.borderOpacity
  );
  const isRibbon = banner.layoutVariant === "top_bar_ribbon";
  const isSplitAccent = banner.layoutVariant === "split_accent_band";
  const borderCss = hasBorder && !isRibbon ? `${effectiveStyle.borderWidthPx}px solid ${borderColor}` : "none";

  const animName = banner.animation ?? "slide_up";
  const animClass = forcePreview && !banner.visible
    ? ""
    : exiting
      ? `banner-exit-${animName}`
      : `banner-enter-${animName}`;

  const showLogoEl = banner.showLogo && banner.logoShape !== "none" && Boolean(logoAsset);
  const showBadgeEl = banner.showBadge && Boolean(activeItem.badgeText.trim());

  return (
    <div
      data-obs-source="banner"
      style={{
        position: "absolute",
        left: `${banner.horizontalMarginPx}px`,
        right: `${banner.horizontalMarginPx}px`,
        bottom: `${banner.bottomOffsetPx}px`,
        height: `${banner.heightPx}px`,
        transform: `translate3d(${banner.offsetX ?? 0}px, 0, 0) scale(${banner.scale ?? 1})`,
        transformOrigin: "center bottom",
        zIndex,
        opacity: isGhost ? 0.68 : 1,
        transition: disableTransition
          ? "none"
          : "bottom 0.35s cubic-bezier(0.16, 1, 0.3, 1), left 0.2s ease, right 0.2s ease",
      }}
    >
      <div
        className={animClass}
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "grid",
          gridTemplateColumns: showLogoEl ? "1fr auto 1fr" : "1fr 1fr",
          alignItems: "center",
          gap: "36px",
          padding: `${banner.paddingY}px ${banner.paddingX}px`,
          borderRadius: `${banner.horizontalMarginPx === 0 && effectiveStyle.borderRadiusPx === 0 ? 0 : effectiveStyle.borderRadiusPx}px`,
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
          borderTop:
            isRibbon && hasBorder
              ? `${effectiveStyle.borderWidthPx}px solid ${borderColor}`
              : borderCss,
          borderBottom:
            isRibbon && hasBorder
              ? `${effectiveStyle.borderWidthPx}px solid ${borderColor}`
              : borderCss,
          boxShadow: effectiveStyle.accentGlow
            ? `0 18px 42px rgba(0,0,0,0.45), 0 0 28px ${hexToRgba(effectiveStyle.accentPrimary, 0.28)}`
            : "none",
          overflow: "hidden",
          contain: "layout style paint",
          transform: "translateZ(0)",
        }}
      >
        {isSplitAccent && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              width: "48%",
              background: `linear-gradient(110deg, ${hexToRgba(effectiveStyle.accentPrimary, 0.16)} 0%, transparent 100%)`,
              pointerEvents: "none",
            }}
          />
        )}

        {effectiveStyle.enableSheen && (
          <div className="banner-sheen-overlay" />
        )}

        {/* Left Heading */}
        <div
          style={{
            position: "relative",
            zIndex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            minWidth: 0,
          }}
        >
          {showBadgeEl && (
            <span
              style={{
                display: "inline-block",
                marginBottom: "8px",
                padding: "4px 14px",
                borderRadius: "999px",
                backgroundColor: effectiveStyle.badgeBg,
                color: effectiveStyle.badgeText,
                fontFamily: fontStack,
                fontSize: "14px",
                fontWeight: 800,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
              }}
            >
              {activeItem.badgeText}
            </span>
          )}
          <div
            style={{
              fontFamily: fontStack,
              fontSize: `${banner.leftFontSizePx}px`,
              fontWeight: banner.leftFontWeight ?? 800,
              lineHeight: 1.06,
              color: effectiveStyle.textPrimary,
              textShadow: effectiveStyle.textShadow
                ? "0 3px 12px rgba(0,0,0,0.65)"
                : "none",
              whiteSpace: "nowrap",
            }}
          >
            {activeItem.leftTitle}
          </div>
        </div>

        {/* Center Circular/Rounded Logo */}
        {showLogoEl && logoAsset && (
          <div
            style={{
              position: "relative",
              zIndex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "24px",
            }}
          >
            {banner.showDividerLine && (
              <div
                style={{
                  width: "2px",
                  height: `${Math.max(70, Math.round(banner.logoSizePx * 0.65))}px`,
                  background: `linear-gradient(180deg, transparent, ${hexToRgba(effectiveStyle.accentSecondary, 0.7)}, transparent)`,
                }}
              />
            )}
            <div
              style={{
                width: `${banner.logoSizePx}px`,
                height: `${banner.logoSizePx}px`,
                flexShrink: 0,
                borderRadius: banner.logoShape === "circle" ? "50%" : "18px",
                backgroundColor: "#ffffff",
                padding: "3px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: effectiveStyle.accentGlow
                  ? `0 0 24px ${hexToRgba(effectiveStyle.accentSecondary, 0.45)}`
                  : "none",
              }}
            >
              <img
                src={resolveBroadcastAssetUrl(logoAsset.url)}
                alt={logoAsset.name}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  borderRadius: banner.logoShape === "circle" ? "50%" : "14px",
                }}
              />
            </div>
            {banner.showDividerLine && (
              <div
                style={{
                  width: "2px",
                  height: `${Math.max(70, Math.round(banner.logoSizePx * 0.65))}px`,
                  background: `linear-gradient(180deg, transparent, ${hexToRgba(effectiveStyle.accentSecondary, 0.7)}, transparent)`,
                }}
              />
            )}
          </div>
        )}

        {/* Right Contact / Sub-block */}
        <div
          style={{
            position: "relative",
            zIndex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: "4px",
            minWidth: 0,
          }}
        >
          {activeItem.rightHeading.trim() && (
            <div
              style={{
                fontFamily: fontStack,
                fontSize: `${banner.rightHeadingFontSizePx}px`,
                fontWeight: banner.rightFontWeight ?? 800,
                lineHeight: 1.08,
                color: effectiveStyle.textSecondary,
                textShadow: effectiveStyle.textShadow
                  ? "0 2px 10px rgba(0,0,0,0.6)"
                  : "none",
                whiteSpace: "nowrap",
              }}
            >
              {activeItem.rightHeading}
            </div>
          )}
          {activeItem.rightSubtext.trim() && (
            <div
              style={{
                fontFamily: fontStack,
                fontSize: `${banner.rightSubtextFontSizePx}px`,
                fontWeight: banner.rightFontWeight ?? 800,
                lineHeight: 1.08,
                fontVariantNumeric: "tabular-nums",
                color: effectiveStyle.textPrimary,
                textShadow: effectiveStyle.textShadow
                  ? "0 2px 10px rgba(0,0,0,0.65)"
                  : "none",
                whiteSpace: "nowrap",
              }}
            >
              {activeItem.rightSubtext}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
