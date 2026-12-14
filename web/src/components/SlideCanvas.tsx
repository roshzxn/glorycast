import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { hexToRgba, normalizeThemePreset } from "../lib/themeDefaults";
import type { PresentationState, VerticalAlign } from "../types";

const BASE_W = 1920;
const BASE_H = 1080;

const LEGACY_ENCODED_FONTS = new Set([
  "Tamil Bible",
  "Tamil-Ananthi",
  "Bamini",
  "Baamini",
  "kambar",
  "tamil",
  "Shusha",
  "Kruti",
  "ML-TTKarthika",
  "ML-TTRevathi",
]);

function resolvePresentationFont(themeOverride?: string | null, modeFont?: string | null): string {
  const over = (themeOverride ?? "").trim();
  if (over) {
    return `"${over}", "Baloo Thambi", "Noto Sans Tamil", sans-serif`;
  }
  const mf = (modeFont ?? "").trim();
  if (mf) {
    return `"${mf}", "Baloo Thambi", "Baloo Thambi 2", "Noto Sans Tamil", sans-serif`;
  }
  return `"Baloo Thambi", "Baloo Thambi 2", "Noto Sans Tamil", sans-serif`;
}

function AutoFitText({
  text,
  fontFamilyCss,
  fontWeight,
  letterSpacingPx,
  color,
  maxFontPx,
  minFontPx = 22,
  boxWidth,
  boxHeight,
  verticalAlign = "center",
  styleExtra,
  rtl = false,
  uppercase = false,
  lineHeight,
}: {
  text: string;
  fontFamilyCss: string;
  fontWeight: number;
  letterSpacingPx: number;
  color: string;
  maxFontPx: number;
  minFontPx?: number;
  boxWidth: number;
  boxHeight: number;
  verticalAlign?: VerticalAlign;
  styleExtra?: React.CSSProperties;
  rtl?: boolean;
  uppercase?: boolean;
  lineHeight?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fontSize, setFontSize] = useState(maxFontPx);
  const [fontTick, setFontTick] = useState(0);

  useEffect(() => {
    let alive = true;
    document.fonts?.ready?.then(() => {
      if (alive) setFontTick((v) => v + 1);
    });
    return () => {
      alive = false;
    };
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || boxWidth <= 20 || boxHeight <= 20) return;

    let lo = Math.max(10, Math.min(minFontPx, maxFontPx));
    let hi = Math.max(lo, maxFontPx);
    let best = lo;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      el.style.fontSize = `${mid}px`;
      if (el.scrollHeight <= boxHeight + 1 && el.scrollWidth <= boxWidth + 1) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    el.style.fontSize = `${best}px`;
    setFontSize(best);
  }, [
    text,
    fontFamilyCss,
    fontWeight,
    letterSpacingPx,
    maxFontPx,
    minFontPx,
    boxWidth,
    boxHeight,
    lineHeight,
    uppercase,
    fontTick,
  ]);

  const formatted = uppercase ? text.toUpperCase() : text;
  const alignItems =
    verticalAlign === "top" ? "flex-start" : verticalAlign === "bottom" ? "flex-end" : "center";

  return (
    <div
      ref={ref}
      style={{
        width: boxWidth,
        height: boxHeight,
        fontFamily: fontFamilyCss,
        fontWeight,
        letterSpacing: letterSpacingPx ? `${letterSpacingPx}px` : undefined,
        color,
        fontSize: `${fontSize}px`,
        direction: rtl ? "rtl" : "ltr",
        lineHeight: lineHeight && lineHeight.trim() ? lineHeight : "1.26",
        display: "flex",
        alignItems,
        justifyContent:
          styleExtra?.textAlign === "left"
            ? "flex-start"
            : styleExtra?.textAlign === "right"
              ? "flex-end"
              : "center",
        whiteSpace: "pre-wrap",
        overflow: "hidden",
        wordBreak: "break-word",
        padding: "10px 24px",
        paintOrder: "stroke fill",
        WebkitFontSmoothing: "antialiased",
        ...styleExtra,
      }}
    >
      <span style={{ width: "100%" }}>{formatted}</span>
    </div>
  );
}

export function SlideCanvas({
  presentation,
  width,
  height,
  interactivePreview = false,
}: {
  presentation: PresentationState;
  width: number;
  height: number;
  interactivePreview?: boolean;
}) {
  const [nowStr, setNowStr] = useState(() => formatClock());

  useEffect(() => {
    if (!presentation.show_date) return;
    const t = window.setInterval(() => setNowStr(formatClock()), 5000);
    return () => window.clearInterval(t);
  }, [presentation.show_date]);

  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const scale = Math.min(safeW / BASE_W, safeH / BASE_H);
  const offsetX = (safeW - BASE_W * scale) / 2;
  const offsetY = (safeH - BASE_H * scale) / 2;

  const t = normalizeThemePreset(presentation.theme);
  const mode = presentation.mode;

  const renderViewport = (backgroundLayer: React.ReactNode, safeContentLayer: React.ReactNode) => (
    <div style={{ width: safeW, height: safeH }} className="relative overflow-hidden bg-black select-none">
      {backgroundLayer}
      <div
        style={{
          position: "absolute",
          left: offsetX,
          top: offsetY,
          width: BASE_W,
          height: BASE_H,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
      >
        {safeContentLayer}
      </div>
    </div>
  );

  if (!presentation.is_live || mode.type === "blank") {
    return (
      <div
        style={{ width: safeW, height: safeH }}
        className="relative overflow-hidden bg-black flex items-center justify-center select-none"
      >
        {interactivePreview && (
          <span className="text-xs text-slate-500 uppercase tracking-widest">Standby / Blank</span>
        )}
      </div>
    );
  }

  if (mode.type === "logo") {
    return (
      <div style={{ width: safeW, height: safeH }} className="relative overflow-hidden bg-black select-none">
        <img src={mode.asset_url} alt="Logo" className="w-full h-full object-cover" />
      </div>
    );
  }

  if (mode.type === "media") {
    return (
      <div style={{ width: safeW, height: safeH }} className="relative overflow-hidden bg-black select-none">
        {mode.kind === "video" ? (
          <video
            key={mode.asset_url}
            src={mode.asset_url}
            autoPlay
            loop
            muted={mode.muted}
            className="w-full h-full"
            style={{ objectFit: mode.fit_contain ? "contain" : "cover" }}
          />
        ) : (
          <img
            src={mode.asset_url}
            alt="Media"
            className="w-full h-full"
            style={{ objectFit: mode.fit_contain ? "contain" : "cover" }}
          />
        )}
      </div>
    );
  }

  // Verse or Lyrics layout driven cleanly by GloryCast ThemePreset properties
  let pText = mode.primary;
  let sText = mode.secondary ?? "";
  let pFontCss = resolvePresentationFont(t.primary_font, mode.primary_font);
  let sFontCss = resolvePresentationFont(t.secondary_font, mode.secondary_font);
  let pRtl = mode.type === "verse" ? mode.primary_rtl : false;
  let sRtl = mode.type === "verse" ? mode.secondary_rtl : false;
  let color1 = t.text1_color_override?.trim() || presentation.text1_color || "#ffffff";
  let color2 = t.text2_color_override?.trim() || presentation.text2_color || "#ffffff";

  if (t.swap_translations && sText.trim().length >= 2) {
    [pText, sText] = [sText, pText];
    [pFontCss, sFontCss] = [sFontCss, pFontCss];
    [pRtl, sRtl] = [sRtl, pRtl];
    [color1, color2] = [color2, color1];
  }

  const showDual = !t.show_primary_lang && sText.trim().length >= 2;
  const maxFont = Math.max(24, t.max_font_size || 80);
  const minFont = Math.max(12, Math.min(maxFont, t.min_font_size ?? 22));
  const outlineW = t.outline_width ?? 4;
  const outlineCol = t.outline_color || "#000000";
  const shadowBlur = t.shadow_blur ?? 14;
  const shadowCol = t.shadow_color || "#000000";

  const sharedBoxStyle: React.CSSProperties = {
    textAlign: t.justification,
    textShadow: t.enable_shadow ? `4px 6px ${shadowBlur}px ${shadowCol}` : "none",
    WebkitTextStroke: t.enable_outline && outlineW > 0 ? `${outlineW}px ${outlineCol}` : undefined,
    paintOrder: "stroke fill",
    border: t.enable_border
      ? `${t.box_border_width ?? 3}px solid ${t.box_border_color || "#ffffff"}`
      : "none",
    backgroundColor: t.enable_black_box
      ? hexToRgba(t.box_bg_color || "#000000", t.box_bg_opacity ?? 0.72)
      : "transparent",
    borderRadius: t.enable_black_box || t.enable_border ? `${t.box_radius ?? 16}px` : undefined,
  };

  let c1Left = t.content1_left;
  const c1Top = t.content1_top;
  let c1W = Math.max(120, t.content1_right - t.content1_left);
  let c1H = showDual
    ? Math.max(100, t.content1_bottom - t.content1_top)
    : Math.max(120, t.content2_bottom - t.content1_top);

  let c2Left = t.content2_left;
  let c2Top = t.content2_top;
  let c2W = Math.max(120, t.content2_right - t.content2_left);
  let c2H = Math.max(100, t.content2_bottom - t.content2_top);

  const isHorizontalStacked =
    (t.proportional_split ?? true) &&
    showDual &&
    Math.abs(t.content1_left - t.content2_left) <= 120 &&
    t.content2_top >= t.content1_bottom - 30 &&
    t.content2_bottom > t.content1_top + 240;

  if (isHorizontalStacked) {
    const gap = 22;
    const totalH = Math.max(200, t.content2_bottom - t.content1_top - gap);
    const len1 = Math.max(20, pText.trim().length);
    const len2 = Math.max(20, sText.trim().length);
    const ratio = Math.min(0.62, Math.max(0.38, len1 / (len1 + len2)));
    c1H = Math.round(totalH * ratio);
    c2H = Math.max(100, totalH - c1H);
    c2Top = c1Top + c1H + gap;
    c1Left = Math.min(t.content1_left, t.content2_left);
    const rightEdge = Math.max(t.content1_right, t.content2_right);
    c1W = Math.max(240, rightEdge - c1Left);
    c2Left = c1Left;
    c2W = c1W;
  }

  const isTitleSlide = mode.type === "lyrics" && Boolean(mode.is_title_slide);
  const showCopyrightFooter =
    mode.type === "lyrics" ? (mode.show_copyright_footer ?? true) : true;

  const refHeader =
    mode.type === "verse"
      ? mode.ref_text
      : isTitleSlide
        ? mode.show_slide_counter
          ? `Slide ${mode.slide_idx + 1} / ${mode.total_slides}`
          : ""
        : mode.show_title_header && mode.show_slide_counter
          ? `${mode.title} (${mode.slide_idx + 1}/${mode.total_slides})`
          : mode.show_title_header
            ? mode.title
            : mode.show_slide_counter
              ? `Slide ${mode.slide_idx + 1} / ${mode.total_slides}`
              : "";
  const copyrightText = showCopyrightFooter ? (mode.copyright || "") : "";

  // Backdrop resolution (per-theme override -> global asset)
  const bgOverride = (t.background_override ?? "").trim();
  const isGradientOverride =
    bgOverride.startsWith("linear-gradient") || bgOverride.startsWith("radial-gradient");
  const resolvedBgUrl = isGradientOverride
    ? null
    : bgOverride
      ? bgOverride.startsWith("/") || bgOverride.startsWith("http")
        ? bgOverride
        : `/media/backgrounds/${bgOverride}`
      : presentation.background_url;
  const resolvedIsVideo = resolvedBgUrl
    ? /\.(mp4|webm|mov)$/i.test(resolvedBgUrl) || (!bgOverride && presentation.is_video_background)
    : false;
  const scrimAlpha = Math.max(
    presentation.shaded_background ? 0.45 : 0,
    t.overlay_scrim_opacity ?? 0
  );

  const backgroundLayer = (
    <>
      {isGradientOverride ? (
        <div className="absolute inset-0" style={{ background: bgOverride }} />
      ) : (
        resolvedBgUrl &&
        (resolvedIsVideo ? (
          <video
            key={resolvedBgUrl}
            src={resolvedBgUrl}
            autoPlay
            loop
            muted
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <img src={resolvedBgUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
        ))
      )}

      {scrimAlpha > 0 && (
        <div
          className="absolute inset-0"
          style={{ backgroundColor: presentation.layer_color || "#000000", opacity: scrimAlpha }}
        />
      )}
    </>
  );

  const hdrLeft = t.header_left ?? 520;
  const hdrTop = t.header_top ?? 26;
  const hdrW = Math.max(180, (t.header_right ?? 1400) - hdrLeft);
  const hdrH = Math.max(44, (t.header_bottom ?? 94) - hdrTop);
  const hdrCenterX = hdrLeft + hdrW / 2;
  const hdrFontCss = resolvePresentationFont(t.header_font || t.primary_font, mode.primary_font);

  const contentLayer = !presentation.theme_only ? (
    <div
      key={presentation.revision}
      className={`absolute inset-0 ${presentation.enable_transition ? "vv-crossfade" : ""}`}
    >
      {refHeader && (
        <div
          style={{
            position: "absolute",
            ...(t.header_auto_width ?? true
              ? {
                  left: hdrCenterX,
                  transform: "translateX(-50%)",
                  minWidth: 300,
                  maxWidth: 1100,
                }
              : {
                  left: hdrLeft,
                  width: hdrW,
                }),
            top: hdrTop,
            height: hdrH,
            fontFamily: hdrFontCss,
            backgroundColor: t.enable_header_box
              ? hexToRgba(t.header_bg_color || "#ffffff", t.header_bg_opacity ?? 0.94)
              : "transparent",
            color: t.enable_header_box ? t.header_text_color || "#111827" : color1,
            borderRadius: `${t.header_radius ?? 14}px`,
            boxShadow: t.enable_header_box ? "0 6px 20px rgba(0, 0, 0, 0.45)" : "none",
            fontSize: `${t.header_font_size ?? 38}px`,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "4px 40px",
            whiteSpace: "nowrap",
            paintOrder: "stroke fill",
            WebkitTextStroke:
              !t.enable_header_box && t.enable_outline
                ? `${Math.max(2, outlineW - 1)}px ${outlineCol}`
                : undefined,
            textShadow: t.enable_header_box ? "none" : `3px 4px 10px ${shadowCol}`,
          }}
        >
          {refHeader}
        </div>
      )}

      {isTitleSlide ? (
        <div
          style={{
            position: "absolute",
            left: 140,
            top: 170,
            width: 1640,
            height: 740,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 24,
            padding: "44px 56px",
            backgroundColor: t.enable_black_box
              ? hexToRgba(t.box_bg_color || "#000000", t.box_bg_opacity ?? 0.72)
              : "transparent",
            border: t.enable_border
              ? `${t.box_border_width ?? 3}px solid ${t.box_border_color || "#ffffff"}`
              : "none",
            borderRadius: t.enable_black_box || t.enable_border ? `${t.box_radius ?? 16}px` : undefined,
          }}
        >
          <AutoFitText
            text={pText}
            fontFamilyCss={pFontCss}
            fontWeight={Math.max(700, t.font_weight ?? 700)}
            letterSpacingPx={t.letter_spacing ?? 0}
            color={color1}
            maxFontPx={Math.min(124, Math.max(76, maxFont + 18))}
            minFontPx={Math.min(minFont, 32)}
            boxWidth={1500}
            boxHeight={showDual ? 340 : 520}
            verticalAlign="center"
            styleExtra={{
              textAlign: "center",
              textShadow: t.enable_shadow ? `4px 6px ${shadowBlur}px ${shadowCol}` : "none",
              WebkitTextStroke:
                t.enable_outline && outlineW > 0 ? `${outlineW}px ${outlineCol}` : undefined,
              paintOrder: "stroke fill",
            }}
            rtl={pRtl}
            uppercase={t.enable_uppercase}
            lineHeight={t.line_height}
          />
          <div
            style={{
              width: 180,
              height: 4,
              borderRadius: 999,
              backgroundColor: color1,
              opacity: 0.55,
            }}
          />
          {showDual && (
            <AutoFitText
              text={sText}
              fontFamilyCss={sFontCss}
              fontWeight={t.font_weight ?? 600}
              letterSpacingPx={t.letter_spacing ?? 0}
              color={color2}
              maxFontPx={Math.min(72, Math.max(38, Math.round(maxFont * 0.68)))}
              minFontPx={Math.min(minFont, 24)}
              boxWidth={1460}
              boxHeight={210}
              verticalAlign="center"
              styleExtra={{
                textAlign: "center",
                textShadow: t.enable_shadow ? `4px 6px ${shadowBlur}px ${shadowCol}` : "none",
                WebkitTextStroke:
                  t.enable_outline && outlineW > 0 ? `${outlineW}px ${outlineCol}` : undefined,
                paintOrder: "stroke fill",
              }}
              rtl={sRtl}
              uppercase={t.enable_uppercase}
              lineHeight={t.line_height}
            />
          )}
        </div>
      ) : (
        <>
          <div style={{ position: "absolute", left: c1Left, top: c1Top }}>
            <AutoFitText
              text={pText}
              fontFamilyCss={pFontCss}
              fontWeight={t.font_weight ?? 700}
              letterSpacingPx={t.letter_spacing ?? 0}
              color={color1}
              maxFontPx={maxFont}
              minFontPx={minFont}
              boxWidth={c1W}
              boxHeight={c1H}
              verticalAlign={t.vertical_align ?? "center"}
              styleExtra={sharedBoxStyle}
              rtl={pRtl}
              uppercase={t.enable_uppercase}
              lineHeight={t.line_height}
            />
          </div>

          {showDual && (
            <div style={{ position: "absolute", left: c2Left, top: c2Top }}>
              <AutoFitText
                text={sText}
                fontFamilyCss={sFontCss}
                fontWeight={t.font_weight ?? 700}
                letterSpacingPx={t.letter_spacing ?? 0}
                color={color2}
                maxFontPx={maxFont}
                minFontPx={minFont}
                boxWidth={c2W}
                boxHeight={c2H}
                verticalAlign={t.vertical_align ?? "center"}
                styleExtra={sharedBoxStyle}
                rtl={sRtl}
                uppercase={t.enable_uppercase}
                lineHeight={t.line_height}
              />
            </div>
          )}
        </>
      )}

      {presentation.show_date && (
        <div
          style={{
            position: "absolute",
            left: 50,
            bottom: 18,
            fontFamily: `"Baloo Thambi", sans-serif`,
            fontWeight: 700,
            fontSize: "22px",
            color: "#e2e8f0",
            textShadow: "2px 2px 6px black",
          }}
        >
          {nowStr}
        </div>
      )}
      {copyrightText && (
        <div
          style={{
            position: "absolute",
            left: 480,
            width: 960,
            bottom: 18,
            textAlign: "center",
            fontFamily: `"Baloo Thambi", sans-serif`,
            fontWeight: 700,
            fontSize: "20px",
            color: "rgba(226, 232, 240, 0.85)",
            textShadow: "2px 2px 6px rgba(0, 0, 0, 0.9)",
          }}
        >
          {copyrightText}
        </div>
      )}
      {(presentation.show_vv_logo || presentation.show_custom_logo) && (
        <div
          style={{
            position: "absolute",
            right: 50,
            bottom: 16,
            textAlign: "right",
            fontFamily: `"Baloo Thambi", sans-serif`,
            fontWeight: 700,
            fontSize: "20px",
            color: "#e2e8f0",
            textShadow: "2px 2px 6px black",
            lineHeight: 1.2,
          }}
        >
          <div>{presentation.show_vv_logo ? "GloryCast" : presentation.logo_line1}</div>
          {(presentation.show_vv_logo || presentation.logo_line2) && (
            <div className="opacity-80">
              {presentation.show_vv_logo ? "Worship Presenter" : presentation.logo_line2}
            </div>
          )}
        </div>
      )}
    </div>
  ) : null;

  return renderViewport(backgroundLayer, contentLayer);
}

function formatClock() {
  const d = new Date();
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ResponsiveSlideCanvas({
  presentation,
  interactivePreview = false,
}: {
  presentation: PresentationState;
  interactivePreview?: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    setW(el.clientWidth || 320);
    const ro = new ResizeObserver((entries) => {
      for (const ent of entries) {
        if (ent.contentRect.width > 0) setW(ent.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={boxRef} style={{ width: "100%", aspectRatio: "16 / 9" }} className="bg-black overflow-hidden">
      <SlideCanvas
        presentation={presentation}
        width={w}
        height={(w * 9) / 16}
        interactivePreview={interactivePreview}
      />
    </div>
  );
}
