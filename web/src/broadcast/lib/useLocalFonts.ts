import { useCallback, useEffect, useState } from "react";
import { apiJson } from "./api";
import type { LocalFontInfo, ServerSnapshotMessage } from "../shared/types";

let cachedLocalFonts: LocalFontInfo[] | null = null;

/**
 * Fetches locally installed OS fonts (fc-list) from /api/local-fonts
 * and exposes refresh() + importLocalFont() for embedding into customFonts.
 */
export function useLocalFonts() {
  const [localFonts, setLocalFonts] = useState<LocalFontInfo[]>(
    () => cachedLocalFonts ?? []
  );
  const [scanning, setScanning] = useState(false);

  const refresh = useCallback(async () => {
    setScanning(true);
    try {
      const res = await apiJson<{ fonts: LocalFontInfo[] }>("/api/local-fonts");
      cachedLocalFonts = res.fonts ?? [];
      setLocalFonts(cachedLocalFonts);
    } catch {
      // keep previous list if offline
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    if (cachedLocalFonts === null) {
      void refresh();
    }
  }, [refresh]);

  const importLocalFont = useCallback(async (family: string) => {
    const res = await apiJson<{ snapshot: ServerSnapshotMessage }>(
      "/api/local-fonts/import",
      "POST",
      { family }
    );
    return res.snapshot;
  }, []);

  const uploadFontFile = useCallback(
    async (family: string, filename: string, dataUrl: string) => {
      const res = await apiJson<{ snapshot: ServerSnapshotMessage }>(
        "/api/fonts",
        "POST",
        { family, filename, dataUrl }
      );
      return res.snapshot;
    },
    []
  );

  return { localFonts, scanning, refresh, importLocalFont, uploadFontFile };
}
