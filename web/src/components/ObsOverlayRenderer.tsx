import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { buildObsSongDisplayLines, hexToRgba, normalizeObsStyle } from "../lib/obsPresets";
import type { ObsAnimationKind, ObsPosition, ObsSettings, PresentationState } from "../types";

const BASE_W = 1920;
const BASE_H = 1080;
const MIN_OBS_SONG_FONT_PX = 18;

const ANIM_CLASS_MAP: Record<ObsAnimationKind, string> = {
  slide_up: "obs-anim-slide-up",
  slide_left: "obs-anim-slide-left",
  fade: "obs-anim-fade",
  zoom_soft: "obs-anim-zoom-soft",
  none: "",
};

const POSITION_FLEX_MAP: Record<
  ObsPosition,
  { justifyContent: React.CSSProperties["justifyContent"]; alignItems: React.CSSProperties["alignItems"] }
> = {
  bottom_third: { justifyContent: "flex-end", alignItems: "center" },
  bottom_left: { justifyContent: "flex-end", alignItems: "flex-start" },
  bottom_right: { justifyContent: "flex-end", alignItems: "flex-end" },
  top_third: { justifyContent: "flex-start", alignItems: "center" },
  top_left: { justifyContent: "flex-start", alignItems: "flex-start" },
  top_right: { justifyContent: "flex-start", alignItems: "flex-end" },
  full_overlay: { justifyContent: "center", alignItems: "center" },
};

function resolveObsFont(styleOverride?: string | null, modeFont?: string | null): string {
  const over = (styleOverride ?? "").trim();
  if (over) {
    return `"${over}", "Baloo Thambi", "Noto Sans Tamil", sans-serif`;
  }
  const mf = (modeFont ?? "").trim();
  if (mf) {
    return `"${mf}", "Baloo Thambi", "Baloo Thambi 2", "Noto Sans Tamil", sans-serif`;
  }
  return `"Baloo Thambi", "Baloo Thambi 2", "Noto Sans Tamil", sans-serif`;
}

export interface ObsOverlayRendererProps {
  obs: ObsSettings;
  presentation: PresentationState;
  width?: number;
  height?: number;
  previewMode?: boolean;
  animationReplayKey?: number;
  linesOverrideApplied?: boolean;
}

export function ObsOverlayRenderer({
  obs,
  presentation,
  width,
  height,
  previewMode = false,
  animationReplayKey = 0,
  linesOverrideApplied = false,
}: ObsOverlayRendererProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const textBoxRef = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<{ w: number; h: number }>({
    w: width ?? (typeof window !== "undefined" ? window.innerWidth : BASE_W),
    h: height ?? (typeof window !== "undefined" ? window.innerHeight : BASE_H),
  });

  useEffect(() => {
    if (width !== undefined && height !== undefined) {
      return;
    }
    const el = hostRef.current;
    if (!el) return;

    const update = () => {
      const cw = el.clientWidth || window.innerWidth || BASE_W;
      const ch = el.clientHeight || window.innerHeight || BASE_H;
      setMeasured((prev) => (prev.w === cw && prev.h === ch ? prev : { w: cw, h: ch }));
    };
    update();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }

    const ro = new ResizeObserver((entries) => {
      for (const ent of entries) {
        const { width: cw, height: ch } = ent.contentRect;
        if (cw > 0 && ch > 0) {
          setMeasured((prev) => (prev.w === cw && prev.h === ch ? prev : { w: cw, h: ch }));
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, height]);

  const safeW = Math.max(1, width ?? measured.w);
  const safeH = Math.max(1, height ?? measured.h);
  const scale = Math.min(safeW / BASE_W, safeH / BASE_H);
  const virtualW = safeW / scale;
  const virtualH = safeH / scale;

  const mode = presentation.mode;
  const visible =
    presentation.is_live &&
    !presentation.theme_only &&
    (mode.type === "verse" || mode.type === "lyrics");

  const style = normalizeObsStyle(obs.style);
  const songMaxLines =
    typeof obs.song_max_lines === "number" && Number.isFinite(obs.song_max_lines)
      ? Math.max(0, Math.min(8, Math.round(obs.song_max_lines)))
      : 2;

  let rawPrimary = visible ? mode.primary : "";
  let rawSecondary = visible && obs.show_secondary ? (mode.secondary ?? "") : "";
  let rawObsPrimary = visible && mode.type === "lyrics" ? (mode.obs_primary ?? "") : "";
  let rawObsSecondary =
    visible && mode.type === "lyrics" && obs.show_secondary ? (mode.obs_secondary ?? "") : "";
  let pFont = visible ? resolveObsFont(style.primary_font, mode.primary_font) : resolveObsFont();
  let sFont = visible ? resolveObsFont(style.secondary_font, mode.secondary_font) : resolveObsFont();
  let pRtl = visible && mode.type === "verse" ? mode.primary_rtl : false;
  let sRtl = visible && mode.type === "verse" ? mode.secondary_rtl : false;

  const canSwapTranslations =
    visible &&
    presentation.theme?.swap_translations &&
    (rawSecondary.trim().length >= 2 || rawObsSecondary.trim().length >= 2);
  if (canSwapTranslations) {
    [rawPrimary, rawSecondary] = [rawSecondary, rawPrimary];
    [rawObsPrimary, rawObsSecondary] = [rawObsSecondary, rawObsPrimary];
    [pFont, sFont] = [sFont, pFont];
    [pRtl, sRtl] = [sRtl, pRtl];
  }

  const songLines =
    visible && mode.type === "lyrics"
      ? buildObsSongDisplayLines({
          primary: rawPrimary,
          secondary: rawSecondary,
          obsPrimary: rawObsPrimary,
          obsSecondary: rawObsSecondary,
          title: mode.title,
          isTitleSlide: mode.is_title_slide,
          songMaxLines,
          showSecondary: Boolean(obs.show_secondary),
          linesOverrideApplied,
        })
      : null;

  const strictLineCap = Boolean(songLines?.strictLineCap);
  const primaryLines = songLines?.primaryLines ?? [];
  const secondaryLines = songLines?.secondaryLines ?? [];
  const primaryLinesKey = strictLineCap ? primaryLines.join("\n") : rawPrimary;
  const secondaryLinesKey = strictLineCap ? secondaryLines.join("\n") : rawSecondary;
  const targetPrimaryPx = style.primary_font_size_px;
  const targetSecondaryPx = style.secondary_font_size_px;

  const [fittedPrimaryPx, setFittedPrimaryPx] = useState<number>(targetPrimaryPx);

  useLayoutEffect(() => {
    if (!visible || !strictLineCap) {
      setFittedPrimaryPx((prev) => (prev === targetPrimaryPx ? prev : targetPrimaryPx));
      return;
    }
    const box = textBoxRef.current;
    if (!box) return;
    const availW = Math.floor(box.clientWidth);
    if (availW <= 40) return;

    const lineEls = Array.from(box.querySelectorAll<HTMLElement>("[data-obs-lyric-line]"));
    if (lineEls.length === 0) {
      setFittedPrimaryPx((prev) => (prev === targetPrimaryPx ? prev : targetPrimaryPx));
      return;
    }

    const secRatio = targetPrimaryPx > 0 ? targetSecondaryPx / targetPrimaryPx : 0.65;
    const applyTestSize = (px: number) => {
      const secPx = Math.max(14, Math.round(px * secRatio));
      for (const el of lineEls) {
        el.style.fontSize = el.dataset.obsLyricLine === "secondary" ? `${secPx}px` : `${px}px`;
      }
    };
    const fitsAt = (px: number): boolean => {
      applyTestSize(px);
      return lineEls.every((el) => el.scrollWidth <= availW + 1);
    };

    let best = targetPrimaryPx;
    if (!fitsAt(targetPrimaryPx)) {
      let lo = Math.min(MIN_OBS_SONG_FONT_PX, targetPrimaryPx);
      let hi = targetPrimaryPx;
      best = lo;
      while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (fitsAt(mid)) {
          best = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
    }

    applyTestSize(best);
    setFittedPrimaryPx((prev) => (prev === best ? prev : best));
  }, [
    visible,
    strictLineCap,
    primaryLinesKey,
    secondaryLinesKey,
    targetPrimaryPx,
    targetSecondaryPx,
    style.primary_weight,
    pFont,
    sFont,
    style.max_width_pct,
    style.edge_margin_px,
    style.padding_x_px,
    safeW,
    safeH,
  ]);

  if (!visible) {
    return (
      <div
        ref={hostRef}
        style={{ width: width ?? "100%", height: height ?? "100%", background: "transparent" }}
        className="relative overflow-hidden select-none flex items-center justify-center"
      >
        {previewMode && (
          <div className="px-3 py-1.5 rounded-full bg-black/55 border border-white/15 text-xs text-slate-300 tracking-wide">
            Live output is currently Blank / Standby
          </div>
        )}
      </div>
    );
  }

  const effectivePrimaryPx = strictLineCap
    ? Math.min(targetPrimaryPx, fittedPrimaryPx)
    : targetPrimaryPx;
  const secRatio = targetPrimaryPx > 0 ? targetSecondaryPx / targetPrimaryPx : 0.65;
  const effectiveSecondaryPx = strictLineCap
    ? Math.max(14, Math.round(effectivePrimaryPx * secRatio))
    : targetSecondaryPx;

  const position = obs.position || "bottom_third";
  const posFlex = POSITION_FLEX_MAP[position] ?? POSITION_FLEX_MAP.bottom_third;
  const animClass = ANIM_CLASS_MAP[style.animation] ?? "";

  const primary = strictLineCap ? primaryLines.join("\n") : rawPrimary;
  const secondary = strictLineCap ? secondaryLines.join("\n") : rawSecondary;
  const hasSecondary = secondary.trim().length >= 2;
  const refHeader = mode.type === "verse" ? mode.ref_text : mode.title;
  const stanzaLabel = mode.type === "lyrics" ? (mode.stanza_label ?? "").trim() : "";
  const slideCounter =
    mode.type === "lyrics" && mode.show_slide_counter
      ? `${mode.slide_idx + 1}/${mode.total_slides}`
      : "";
  const isTitleSlide = mode.type === "lyrics" && Boolean(mode.is_title_slide);
  const showHeader = !isTitleSlide && style.show_header_badge && Boolean(refHeader.trim());

  const copyrightText =
    !isTitleSlide &&
    style.show_copyright &&
    (mode.copyright ?? "").trim() &&
    (mode.type !== "lyrics" || mode.show_copyright_footer !== false)
      ? mode.copyright.trim()
      : "";

  const bgFill = hexToRgba(style.bg_color, style.bg_opacity);
  const bgFillSecondary = hexToRgba(style.bg_color_secondary, style.bg_opacity);
  const borderCss =
    style.border_width_px > 0 && style.border_opacity > 0
      ? `${style.border_width_px}px solid ${hexToRgba(style.border_color, style.border_opacity)}`
      : "none";
  const blurCss = style.backdrop_blur_px > 0 ? `blur(${style.backdrop_blur_px}px)` : undefined;
  const badgeBg = hexToRgba(style.header_bg_color, style.header_bg_opacity);
  const alignSelfFlex =
    style.text_align === "center"
      ? "center"
      : style.text_align === "right"
        ? "flex-end"
        : "flex-start";

  const textEffectStyle: React.CSSProperties = {
    WebkitTextStroke:
      style.text_outline_px > 0
        ? `${style.text_outline_px}px ${style.text_outline_color || "#000000"}`
        : undefined,
    paintOrder: "stroke fill",
    textShadow: style.text_shadow
      ? style.variant === "floating_outline"
        ? "0 3px 14px rgba(0,0,0,0.96), 0 1px 4px rgba(0,0,0,0.95)"
        : "0 2px 10px rgba(0,0,0,0.88)"
      : "none",
  };

  const renderBadge = (floating = false) => {
    if (!showHeader) return null;
    const pillRadius = Math.min(999, Math.max(6, style.border_radius_px));
    return (
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "8px",
          alignSelf: alignSelfFlex,
          backgroundColor: badgeBg,
          color: style.header_text_color,
          fontSize: `${style.header_font_size_px}px`,
          fontFamily: pFont,
          fontWeight: 700,
          letterSpacing: style.header_uppercase ? "0.08em" : "0.02em",
          textTransform: style.header_uppercase ? "uppercase" : "none",
          padding: floating ? "5px 16px" : "4px 12px",
          borderRadius: `${pillRadius}px`,
          border: `1px solid ${hexToRgba(style.accent_color, 0.35)}`,
          boxShadow: floating ? "0 6px 18px rgba(0,0,0,0.45)" : undefined,
          lineHeight: 1.25,
          maxWidth: "100%",
        }}
      >
        <span>{refHeader}</span>
        {stanzaLabel && (
          <span
            style={{
              opacity: 0.85,
              fontSize: "0.86em",
              paddingLeft: "6px",
              borderLeft: `1px solid ${hexToRgba(style.header_text_color, 0.35)}`,
            }}
          >
            {stanzaLabel}
          </span>
        )}
        {slideCounter && (
          <span style={{ opacity: 0.78, fontSize: "0.84em" }}>{slideCounter}</span>
        )}
      </div>
    );
  };

  const lyricTextKey =
    mode.type === "lyrics"
      ? `lt-${mode.song_id}-${mode.slide_idx}-${mode.obs_sub_index ?? 0}-${primaryLinesKey}-${secondaryLinesKey}`
      : `vt-${presentation.revision}`;

  const renderTextLines = () => (
    <div
      ref={textBoxRef}
      key={lyricTextKey}
      className={mode.type === "lyrics" && style.animation !== "none" ? "obs-anim-fade" : undefined}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: strictLineCap ? "6px" : "8px",
        textAlign: style.text_align,
        minWidth: 0,
      }}
    >
      {strictLineCap ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
          {primaryLines.map((line, i) => (
            <div
              key={`${i}-${line}`}
              data-obs-lyric-line="primary"
              style={{
                fontFamily: pFont,
                fontSize: `${effectivePrimaryPx}px`,
                fontWeight: style.primary_weight,
                color: style.primary_color,
                direction: pRtl ? "rtl" : "ltr",
                lineHeight: 1.28,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                maxWidth: "100%",
                letterSpacing: isTitleSlide ? "0.02em" : undefined,
                ...textEffectStyle,
              }}
            >
              {line}
            </div>
          ))}
        </div>
      ) : (
        <div
          style={{
            fontFamily: pFont,
            fontSize: `${effectivePrimaryPx}px`,
            fontWeight: style.primary_weight,
            color: style.primary_color,
            direction: pRtl ? "rtl" : "ltr",
            lineHeight: 1.32,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            overflowWrap: "anywhere",
            ...textEffectStyle,
          }}
        >
          {primary}
        </div>
      )}

      {hasSecondary &&
        (strictLineCap ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "3px",
              minWidth: 0,
              paddingTop: "4px",
              borderTop:
                style.variant === "floating_outline" || style.variant === "broadcast_ticker"
                  ? undefined
                  : `1px solid ${hexToRgba(style.border_color, Math.min(0.22, style.border_opacity + 0.06))}`,
            }}
          >
            {secondaryLines.map((line, i) => (
              <div
                key={`sec-${i}-${line}`}
                data-obs-lyric-line="secondary"
                style={{
                  fontFamily: sFont,
                  fontSize: `${effectiveSecondaryPx}px`,
                  fontWeight: Math.max(400, style.primary_weight - 100),
                  color: style.secondary_color,
                  direction: sRtl ? "rtl" : "ltr",
                  lineHeight: 1.3,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  maxWidth: "100%",
                  ...textEffectStyle,
                }}
              >
                {line}
              </div>
            ))}
          </div>
        ) : (
          <div
            style={{
              fontFamily: sFont,
              fontSize: `${effectiveSecondaryPx}px`,
              fontWeight: Math.max(400, style.primary_weight - 100),
              color: style.secondary_color,
              direction: sRtl ? "rtl" : "ltr",
              lineHeight: 1.34,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              overflowWrap: "anywhere",
              paddingTop: "4px",
              borderTop:
                style.variant === "floating_outline" || style.variant === "broadcast_ticker"
                  ? undefined
                  : `1px solid ${hexToRgba(style.border_color, Math.min(0.22, style.border_opacity + 0.06))}`,
              ...textEffectStyle,
            }}
          >
            {secondary}
          </div>
        ))}

      {copyrightText && (
        <div
          style={{
            fontFamily: sFont,
            fontSize: `${Math.max(12, Math.round(style.header_font_size_px * 0.85))}px`,
            color: hexToRgba(style.secondary_color, 0.82),
            textAlign: style.text_align,
            paddingTop: "2px",
            ...textEffectStyle,
          }}
        >
          {copyrightText}
        </div>
      )}
    </div>
  );

  const isFloatingOutline = style.variant === "floating_outline";
  const hasVisibleCardFill = !isFloatingOutline || style.bg_opacity > 0.02;

  const baseCardStyle: React.CSSProperties = {
    position: "relative",
    display: "flex",
    flexDirection: style.variant === "broadcast_ticker" ? "row" : "column",
    alignItems: style.variant === "broadcast_ticker" ? "center" : "stretch",
    gap: style.variant === "broadcast_ticker" ? "20px" : "10px",
    borderRadius: `${style.border_radius_px}px`,
    paddingLeft:
      style.variant === "accent_bar" && style.text_align !== "right"
        ? `${style.padding_x_px + style.accent_width_px}px`
        : `${style.padding_x_px}px`,
    paddingRight:
      style.variant === "accent_bar" && style.text_align === "right"
        ? `${style.padding_x_px + style.accent_width_px}px`
        : `${style.padding_x_px}px`,
    paddingTop:
      style.variant === "split_badge" && showHeader
        ? `${style.padding_y_px + Math.round(style.header_font_size_px * 0.85)}px`
        : `${style.padding_y_px}px`,
    paddingBottom: `${style.padding_y_px}px`,
    overflow: style.variant === "split_badge" ? "visible" : "hidden",
    background: !hasVisibleCardFill
      ? "transparent"
      : style.variant === "glass_card"
        ? bgFill
        : style.variant === "gradient_banner"
          ? `linear-gradient(135deg, ${bgFill} 0%, ${bgFillSecondary} 100%)`
          : `linear-gradient(95deg, ${bgFill} 0%, ${bgFillSecondary} 100%)`,
    backdropFilter: hasVisibleCardFill ? blurCss : undefined,
    WebkitBackdropFilter: hasVisibleCardFill ? blurCss : undefined,
    border: hasVisibleCardFill ? borderCss : "none",
    boxShadow: !hasVisibleCardFill
      ? "none"
      : style.variant === "glass_card"
        ? "0 20px 54px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.16)"
        : "0 18px 46px rgba(0, 0, 0, 0.5)",
  };

  if (style.variant === "gradient_banner" && style.accent_width_px > 0) {
    baseCardStyle.borderTop = `${Math.max(2, Math.min(8, style.accent_width_px))}px solid ${style.accent_color}`;
  } else if (style.variant === "broadcast_ticker" && style.accent_width_px > 0) {
    baseCardStyle.borderBottom = `${Math.max(2, Math.min(8, style.accent_width_px))}px solid ${style.accent_color}`;
  } else if (style.variant === "split_badge" && style.accent_width_px > 0) {
    baseCardStyle.borderTop = `${Math.max(2, Math.min(6, style.accent_width_px))}px solid ${style.accent_color}`;
  }

  const badgeLiftPx = showHeader ? Math.round(style.header_font_size_px * 0.85) : 0;

  return (
    <div
      ref={hostRef}
      style={{
        width: width ?? "100%",
        height: height ?? "100%",
        background: "transparent",
      }}
      className="relative overflow-hidden select-none"
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: virtualW,
          height: virtualH,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          padding: `${style.edge_margin_px}px`,
          display: "flex",
          flexDirection: "column",
          justifyContent: posFlex.justifyContent,
          alignItems: posFlex.alignItems,
          boxSizing: "border-box",
          pointerEvents: "none",
        }}
      >
        <div
          key={`${
            mode.type === "lyrics" ? `song-${mode.song_id}` : presentation.revision
          }-${style.animation}-${animationReplayKey}`}
          className={animClass}
          style={{
            width: `${style.max_width_pct}%`,
            maxWidth: "100%",
            maxHeight: "100%",
            position: "relative",
            paddingTop: style.variant === "split_badge" ? `${badgeLiftPx}px` : undefined,
          }}
        >
          {style.variant === "split_badge" && showHeader && (
            <div
              style={{
                position: "absolute",
                top: 0,
                left: style.text_align === "left" ? `${style.padding_x_px}px` : style.text_align === "center" ? "50%" : undefined,
                right: style.text_align === "right" ? `${style.padding_x_px}px` : undefined,
                transform: style.text_align === "center" ? "translateX(-50%)" : undefined,
                zIndex: 3,
                maxWidth: `calc(100% - ${style.padding_x_px * 2}px)`,
              }}
            >
              {renderBadge(true)}
            </div>
          )}

          <div style={baseCardStyle}>
            {style.variant === "accent_bar" && style.accent_width_px > 0 && (
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: style.text_align === "right" ? undefined : 0,
                  right: style.text_align === "right" ? 0 : undefined,
                  width: `${style.accent_width_px}px`,
                  backgroundColor: style.accent_color,
                }}
              />
            )}

            {style.variant === "glass_card" && style.accent_width_px > 0 && (
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  left: "12%",
                  right: "12%",
                  height: `${Math.min(3, style.accent_width_px)}px`,
                  background: `linear-gradient(90deg, transparent, ${style.accent_color}, transparent)`,
                  opacity: 0.85,
                }}
              />
            )}

            {style.variant === "broadcast_ticker" ? (
              <>
                {showHeader && (
                  <div style={{ flexShrink: 0, order: style.text_align === "right" ? 2 : 0 }}>
                    {renderBadge(false)}
                  </div>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>{renderTextLines()}</div>
              </>
            ) : (
              <>
                {style.variant !== "split_badge" && renderBadge(false)}
                {renderTextLines()}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
