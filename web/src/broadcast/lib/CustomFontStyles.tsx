import { useEffect } from "react";
import type { FontAsset } from "../shared/types";
import { resolveBroadcastAssetUrl } from "./api";

function escapeCssString(raw: string): string {
  return raw.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/**
 * Injects @font-face rules for user-uploaded custom fonts into the active document
 * so Studio preview and every /overlay* OBS Browser Source render them live.
 */
export function CustomFontStyles({ fonts }: { fonts: FontAsset[] }) {
  const css = fonts
    .map(
      (f) =>
        `@font-face { font-family: "${escapeCssString(f.family)}"; src: url("${escapeCssString(resolveBroadcastAssetUrl(f.url))}") format("${f.format}"); font-weight: 100 900; font-style: normal; font-display: block; }`
    )
    .join("\n");

  useEffect(() => {
    if (fonts.length === 0) return;
    Promise.all(
      fonts.map((f) =>
        document.fonts
          .load(`600 24px "${f.family}"`)
          .catch(() => [])
      )
    ).catch(() => {});
  }, [fonts]);

  if (!css) return null;
  return <style data-berachah-custom-fonts="true">{css}</style>;
}
