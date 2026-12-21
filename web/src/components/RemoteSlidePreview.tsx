import { memo, useEffect, useMemo, useRef, useState } from "react";
import { resolvePresentationFont } from "./AutoFitText";
import { resolveBackendUrl } from "../lib/backend";
import { hexToRgba, normalizeThemePreset } from "../lib/themeDefaults";
import type { PresentationState } from "../types";

/**
 * Pure-math font size estimator that fits multi-line / wrapped text inside
 * `boxWidth x boxHeight` without touching the DOM (0 layout reflows).
 */
function estimateFitFontPx(
  text: string,
  boxWidth: number,
  boxHeight: number,
  maxPx: number,
  minPx: number,
  lineHeight: number
): number {
  const clean = text.trim();
  if (!clean || boxWidth <= 20 || boxHeight <= 16) return minPx;
  const lines = clean.split(/\r?\n/);

  let lo = Math.max(8, Math.min(minPx, maxPx));
  let hi = Math.max(lo, maxPx);
  let best = lo;

  // Binary search over pure arithmetic (~6 iterations, < 0.02 ms)
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const avgCharW = mid * 0.56;
    const charsPerLine = Math.max(4, Math.floor((boxWidth - 8) / avgCharW));
    let visualLines = 0;
    for (const line of lines) {
      const len = Math.max(1, line.trim().length);
      visualLines += Math.max(1, Math.ceil(len / charsPerLine));
    }
    const neededH = visualLines * mid * lineHeight + 6;
    if (neededH <= boxHeight) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

export interface RemoteSlidePreviewProps {
  presentation: PresentationState;
  obsMaxLines?: number;
  optimistic?: boolean;
  visualPreview: boolean;
  onToggleVisualPreview: () => void;
}

/**
 * Fixed 16:9 zero-reflow slide preview for Phone Remote.
 * Mirrors the active theme colors, scrim, backdrop image, header pill, dual text layout,
 * title slide formatting, and OBS sub-page status without 1920x1080 DOM scaling or
 * AutoFitText synchronous layout thrashing.
 */
export const RemoteSlidePreview = memo(function RemoteSlidePreview({
  presentation,
  obsMaxLines = 2,
  optimistic = false,
  visualPreview,
  onToggleVisualPreview,
}: RemoteSlidePreviewProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(340);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    if (el.clientWidth > 0) setBoxWidth(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      for (const ent of entries) {
        if (ent.contentRect.width > 0) setBoxWidth(ent.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = boxWidth / 1920;
  const boxHeight = (boxWidth * 9) / 16;
  const mode = presentation.mode;
  const t = useMemo(() => normalizeThemePreset(presentation.theme), [presentation.theme]);

  // Status badge
  let badge = "STANDBY";
  let badgeStyle = { backgroundColor: "rgba(71, 85, 105, 0.88)", color: "#e2e8f0" };
  if (presentation.is_live) {
    if (mode.type === "blank") {
      badge = "BLANK";
      badgeStyle = { backgroundColor: "rgba(217, 119, 6, 0.92)", color: "#ffffff" };
    } else if (mode.type === "logo") {
      badge = "LOGO";
      badgeStyle = { backgroundColor: "rgba(14, 116, 144, 0.92)", color: "#ffffff" };
    } else if (mode.type === "media") {
      badge = mode.kind.toUpperCase();
      badgeStyle = { backgroundColor: "rgba(14, 116, 144, 0.92)", color: "#ffffff" };
    } else if (presentation.theme_only) {
      badge = "THEME ONLY";
      badgeStyle = { backgroundColor: "rgba(217, 119, 6, 0.92)", color: "#ffffff" };
    } else {
      badge = "ON AIR";
      badgeStyle = { backgroundColor: "rgba(220, 38, 38, 0.92)", color: "#ffffff" };
    }
  }

  // Backdrop resolution (no heavy <video autoPlay> on phones in fast mode)
  const bgOverride = (t.background_override ?? "").trim();
  const isGradientOverride =
    bgOverride.startsWith("linear-gradient") || bgOverride.startsWith("radial-gradient");
  const rawBgUrl = isGradientOverride
    ? null
    : bgOverride
      ? bgOverride.startsWith("/") || bgOverride.startsWith("http")
        ? bgOverride
        : `/media/backgrounds/${bgOverride}`
      : presentation.background_url;
  const resolvedBgUrl = rawBgUrl ? resolveBackendUrl(rawBgUrl) : null;
  const resolvedIsVideo = resolvedBgUrl
    ? /\.(mp4|webm|mov)$/i.test(resolvedBgUrl) || (!bgOverride && presentation.is_video_background)
    : false;
  const scrimAlpha = Math.max(
    presentation.shaded_background ? 0.45 : 0,
    t.overlay_scrim_opacity ?? 0
  );

  // Content prep for verse / lyrics
  let pText = "";
  let sText = "";
  let pFontCss = resolvePresentationFont(t.primary_font, null);
  let sFontCss = resolvePresentationFont(t.secondary_font, null);
  let pRtl = false;
  let sRtl = false;
  let color1 = t.text1_color_override?.trim() || presentation.text1_color || "#ffffff";
  let color2 = t.text2_color_override?.trim() || presentation.text2_color || "#cbd5e1";
  let refHeader = "";
  let nextPreview = "";
  let obsBadge = "";

  if (mode.type === "verse" || mode.type === "lyrics") {
    pText = mode.primary;
    sText = mode.secondary ?? "";
    pFontCss = resolvePresentationFont(t.primary_font, mode.primary_font);
    sFontCss = resolvePresentationFont(t.secondary_font, mode.secondary_font);
    if (mode.type === "verse") {
      pRtl = mode.primary_rtl;
      sRtl = mode.secondary_rtl;
      refHeader = mode.ref_text;
      nextPreview = mode.primary_next ?? "";
    } else {
      refHeader = mode.stanza_label
        ? `${mode.title} (${mode.slide_idx + 1}/${Math.max(1, mode.total_slides)}) • ${mode.stanza_label}`
        : `${mode.title} (${mode.slide_idx + 1}/${Math.max(1, mode.total_slides)})`;
      nextPreview = mode.primary_next ?? "";
      if ((mode.obs_sub_count ?? 1) > 1) {
        const subIdx = mode.obs_sub_index ?? 0;
        const lp = Math.max(1, obsMaxLines);
        const start = subIdx * lp + 1;
        const end = (subIdx + 1) * lp;
        obsBadge = `OBS L${lp === 1 ? start : `${start}-${end}`} (${subIdx + 1}/${mode.obs_sub_count})`;
      }
    }
    if (t.swap_translations && sText.trim().length >= 2) {
      [pText, sText] = [sText, pText];
      [pFontCss, sFontCss] = [sFontCss, pFontCss];
      [pRtl, sRtl] = [sRtl, pRtl];
      [color1, color2] = [color2, color1];
    }
  }

  const showDual =
    (mode.type === "verse" || mode.type === "lyrics") &&
    !t.show_primary_lang &&
    sText.trim().length >= 2;
  const isTitleSlide = mode.type === "lyrics" && Boolean(mode.is_title_slide);
  const lineH = Number.parseFloat(t.line_height || "1.24") || 1.24;

  const usableW = Math.max(120, boxWidth - 24);
  const usableH = Math.max(48, boxHeight - 44 - (refHeader ? 22 : 4));
  const primaryH = showDual ? Math.round(usableH * 0.56) : usableH;
  const secondaryH = showDual ? Math.max(24, usableH - primaryH - 4) : 0;

  const scaledMax = Math.max(14, Math.round((t.max_font_size || 78) * scale * 1.18));
  const scaledMin = Math.max(9, Math.round((t.min_font_size ?? 22) * scale * 1.1));
  const pFontPx = estimateFitFontPx(
    t.enable_uppercase ? pText.toUpperCase() : pText,
    usableW,
    primaryH,
    isTitleSlide ? Math.min(28, scaledMax + 4) : scaledMax,
    scaledMin,
    lineH
  );
  const sFontPx = showDual
    ? estimateFitFontPx(
        t.enable_uppercase ? sText.toUpperCase() : sText,
        usableW,
        secondaryH,
        Math.max(12, Math.round(pFontPx * 0.88)),
        Math.max(8, scaledMin - 1),
        lineH
      )
    : 10;

  const showBackdrop =
    presentation.is_live && mode.type !== "blank" && mode.type !== "logo" && mode.type !== "media";

  return (
    <div
      ref={boxRef}
      style={{ width: "100%", aspectRatio: "16 / 9" }}
      className="position-relative overflow-hidden bg-black select-none"
    >
      {/* Background layer */}
      {showBackdrop && (
        <>
          {isGradientOverride ? (
            <div className="position-absolute top-0 start-0 w-100 h-100" style={{ background: bgOverride }} />
          ) : resolvedBgUrl && !resolvedIsVideo ? (
            <img
              key={resolvedBgUrl}
              src={resolvedBgUrl}
              alt=""
              decoding="async"
              className="position-absolute top-0 start-0 w-100 h-100 object-fit-cover"
            />
          ) : (
            <div
              className="position-absolute top-0 start-0 w-100 h-100"
              style={{
                background:
                  "radial-gradient(circle at 30% 25%, rgba(30, 58, 138, 0.52), rgba(2, 6, 23, 0.96) 72%)",
              }}
            />
          )}
          {scrimAlpha > 0 && (
            <div
              className="position-absolute top-0 start-0 w-100 h-100"
              style={{
                backgroundColor: presentation.layer_color || "#000000",
                opacity: scrimAlpha,
              }}
            />
          )}
        </>
      )}

      {/* Logo / Media Modes */}
      {presentation.is_live && mode.type === "logo" && (
        <img
          src={resolveBackendUrl(mode.asset_url)}
          alt="Logo"
          decoding="async"
          className="position-absolute top-0 start-0 w-100 h-100 object-fit-cover"
        />
      )}

      {presentation.is_live && mode.type === "media" && (
        mode.kind === "image" ? (
          <img
            src={resolveBackendUrl(mode.asset_url)}
            alt="Media"
            decoding="async"
            className="position-absolute top-0 start-0 w-100 h-100"
            style={{ objectFit: mode.fit_contain ? "contain" : "cover" }}
          />
        ) : (
          <div className="position-absolute top-0 start-0 w-100 h-100 d-flex flex-column align-items-center justify-content-center text-light px-3 text-center">
            <i className="bi-film fs-4 text-info mb-1" />
            <div className="small fw-semibold text-truncate w-100">
              {mode.asset_url.split("/").pop() || "Video Playing"}
            </div>
          </div>
        )
      )}

      {/* Standby / Blank state */}
      {(!presentation.is_live || mode.type === "blank") && (
        <div className="position-absolute top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center">
          <span
            className="text-uppercase fw-semibold text-body-secondary"
            style={{ fontSize: "0.72rem", letterSpacing: "0.14em" }}
          >
            {presentation.is_live ? "Screen Blanked" : "Standby / Ready"}
          </span>
        </div>
      )}

      {/* Verse / Lyrics text content */}
      {presentation.is_live &&
        !presentation.theme_only &&
        (mode.type === "verse" || mode.type === "lyrics") && (
          <div
            className="position-absolute top-0 start-0 w-100 h-100 d-flex flex-column justify-content-between"
            style={{ padding: "24px 12px 18px" }}
          >
            {/* Reference / Song Header */}
            <div className="d-flex justify-content-center" style={{ minHeight: 16 }}>
              {refHeader && (
                <div
                  className="text-truncate vv-script-bold fw-bold"
                  style={{
                    maxWidth: "82%",
                    padding: "1px 10px",
                    borderRadius: `${Math.min(10, Math.round((t.header_radius ?? 12) * scale + 4))}px`,
                    backgroundColor: t.enable_header_box
                      ? hexToRgba(t.header_bg_color || "#ffffff", t.header_bg_opacity ?? 0.92)
                      : "rgba(0, 0, 0, 0.42)",
                    color: t.enable_header_box ? t.header_text_color || "#111827" : color1,
                    fontSize: "0.72rem",
                    boxShadow: "0 1px 4px rgba(0,0,0,0.45)",
                  }}
                >
                  {refHeader}
                </div>
              )}
            </div>

            {/* Primary + Secondary Text Area */}
            <div
              className="flex-grow-1 d-flex flex-column justify-content-center gap-1 my-1 overflow-hidden"
              style={{
                backgroundColor: t.enable_black_box
                  ? hexToRgba(t.box_bg_color || "#000000", t.box_bg_opacity ?? 0.68)
                  : undefined,
                border: t.enable_border
                  ? `1px solid ${t.box_border_color || "#ffffff"}`
                  : undefined,
                borderRadius: t.enable_black_box || t.enable_border ? 6 : undefined,
                padding: t.enable_black_box || t.enable_border ? "4px 8px" : "2px 4px",
              }}
            >
              <div
                style={{
                  fontFamily: pFontCss,
                  fontWeight: Math.max(600, t.font_weight ?? 700),
                  fontSize: `${pFontPx}px`,
                  lineHeight: lineH,
                  color: color1,
                  direction: pRtl ? "rtl" : "ltr",
                  textAlign: isTitleSlide ? "center" : t.justification,
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                  textShadow: "0 1px 4px rgba(0, 0, 0, 0.9)",
                  maxHeight: primaryH,
                  overflowY: "auto",
                }}
              >
                {t.enable_uppercase ? pText.toUpperCase() : pText}
              </div>

              {isTitleSlide && showDual && (
                <div
                  className="mx-auto"
                  style={{
                    width: 44,
                    height: 2,
                    borderRadius: 99,
                    backgroundColor: color1,
                    opacity: 0.55,
                  }}
                />
              )}

              {showDual && (
                <div
                  style={{
                    fontFamily: sFontCss,
                    fontWeight: t.font_weight ?? 600,
                    fontSize: `${sFontPx}px`,
                    lineHeight: lineH,
                    color: color2,
                    direction: sRtl ? "rtl" : "ltr",
                    textAlign: isTitleSlide ? "center" : t.justification,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    textShadow: "0 1px 4px rgba(0, 0, 0, 0.9)",
                    maxHeight: secondaryH,
                    overflowY: "auto",
                  }}
                >
                  {t.enable_uppercase ? sText.toUpperCase() : sText}
                </div>
              )}
            </div>

            {/* Subtle Next / OBS Cue Footer */}
            <div style={{ minHeight: 12 }} />
          </div>
        )}

      {/* Top-Left Live Status Pill */}
      <div
        className="position-absolute top-0 start-0 m-1.5 d-flex align-items-center gap-1"
        style={{ zIndex: 4 }}
      >
        <span
          className="badge fw-bold"
          style={{ ...badgeStyle, fontSize: "0.62rem", letterSpacing: "0.04em" }}
        >
          {badge}
        </span>
        {optimistic && (
          <span
            className="badge text-bg-dark border border-secondary-subtle"
            style={{ fontSize: "0.58rem", opacity: 0.85 }}
          >
            Syncing
          </span>
        )}
      </div>

      {/* Top-Right HD/Fast Preview Toggle */}
      <button
        type="button"
        id="remote-preview-mode-btn"
        className="btn btn-sm position-absolute top-0 end-0 m-1.5 py-0 px-1.5 text-white border-0"
        style={{
          zIndex: 5,
          fontSize: "0.6rem",
          backgroundColor: "rgba(9, 9, 11, 0.72)",
          touchAction: "manipulation",
        }}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onToggleVisualPreview();
        }}
        title={visualPreview ? "Switch to fast 16:9 preview" : "Switch to full HD canvas preview"}
      >
        {visualPreview ? "HD" : "Fast"}
      </button>

      {/* Bottom Bar: OBS sub-slide badge + Next cue + Swipe hint */}
      <div
        className="position-absolute bottom-0 start-0 end-0 d-flex justify-content-between align-items-center gap-2 px-2 py-0.5 text-white"
        style={{
          zIndex: 4,
          fontSize: "0.62rem",
          background: "linear-gradient(transparent, rgba(0, 0, 0, 0.78))",
          pointerEvents: "none",
        }}
      >
        <div className="d-flex align-items-center gap-1.5 min-w-0 flex-grow-1">
          {obsBadge && (
            <span className="badge text-bg-info shrink-0" style={{ fontSize: "0.58rem" }}>
              {obsBadge}
            </span>
          )}
          {nextPreview && (
            <span className="text-truncate text-white-75 vv-script-bold">
              Next: {nextPreview.replace(/\s+/g, " ").trim()}
            </span>
          )}
        </div>
        <span className="text-white-50 shrink-0" style={{ fontSize: "0.58rem" }}>
          Swipe &larr;/&rarr;
        </span>
      </div>
    </div>
  );
});
