import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { VerticalAlign } from "../types";

export function resolvePresentationFont(
  themeOverride?: string | null,
  modeFont?: string | null
): string {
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

export function AutoFitText({
  text,
  fontFamilyCss,
  fontWeight,
  letterSpacingPx = 0,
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
  paddingCss = "10px 24px",
}: {
  text: string;
  fontFamilyCss: string;
  fontWeight: number;
  letterSpacingPx?: number;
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
  paddingCss?: string;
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
    paddingCss,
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
        padding: paddingCss,
        paintOrder: "stroke fill",
        WebkitFontSmoothing: "antialiased",
        ...styleExtra,
      }}
    >
      <span style={{ width: "100%" }}>{formatted}</span>
    </div>
  );
}
