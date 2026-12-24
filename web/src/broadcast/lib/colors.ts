export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num) || full.length !== 6) {
    return `rgba(15, 23, 42, ${alpha})`;
  }
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

export function resolveFontStack(primaryFont: string, tamilFont: string): string {
  const p = primaryFont.trim() || "Inter Display";
  const t = tamilFont.trim() || "Mukta Malar";
  return `"${p}", "${t}", "Noto Sans Tamil", "Inter", system-ui, sans-serif`;
}
