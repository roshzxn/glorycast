import { useEffect, useState } from "react";

export const DEFAULT_BACKEND_PORT = 50010;
export const BACKEND_STORAGE_KEY = "glorycast_backend_url";
export const BACKEND_HISTORY_KEY = "glorycast_backend_history";
export const BACKEND_CHANGED_EVENT = "glorycast:backend-changed";
const MAX_BACKEND_HISTORY = 6;

export interface BackendHealthResult {
  ok: boolean;
  url: string;
  stats?: {
    bible_versions: number;
    bible_verses: number;
    songs: number;
    chords: number;
  };
  error?: string;
}

const LOCAL_SENTINELS = new Set(["", "local", "self", "default", "reset", "none"]);

function hasExplicitPort(rawWithoutScheme: string): boolean {
  const authority = rawWithoutScheme.split(/[/?#]/, 1)[0] ?? "";
  if (authority.startsWith("[")) {
    return /\]:\d+$/.test(authority);
  }
  return /:\d+$/.test(authority);
}

/**
 * Normalize a user-supplied backend PC address (IP, host:port, or full URL) into a
 * canonical origin (`http://host:port`), or `""` for local/same-origin mode.
 */
export function normalizeBackendUrl(raw: string, currentOrigin?: string): string {
  const trimmed = raw.trim();
  if (LOCAL_SENTINELS.has(trimmed.toLowerCase())) {
    return "";
  }

  let candidate = trimmed;
  if (/^ws:\/\//i.test(candidate)) {
    candidate = `http://${candidate.slice(5)}`;
  } else if (/^wss:\/\//i.test(candidate)) {
    candidate = `https://${candidate.slice(6)}`;
  } else if (!/^https?:\/\//i.test(candidate)) {
    candidate = `http://${candidate}`;
  }

  const withoutScheme = candidate.replace(/^https?:\/\//i, "");
  const parsed = new URL(candidate);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Backend URL must use http:// or https://");
  }
  if (!parsed.hostname) {
    throw new Error("Enter a valid PC IP address or hostname");
  }

  if (parsed.protocol === "http:" && !parsed.port && !hasExplicitPort(withoutScheme)) {
    parsed.port = String(DEFAULT_BACKEND_PORT);
  }

  const origin = parsed.origin;
  const compareOrigin =
    currentOrigin ?? (typeof window !== "undefined" ? window.location.origin : undefined);
  if (compareOrigin && origin === compareOrigin) {
    return "";
  }
  return origin;
}

export function validateBackendUrl(
  raw: string,
  currentOrigin?: string
): { ok: true; url: string } | { ok: false; error: string } {
  try {
    return { ok: true, url: normalizeBackendUrl(raw, currentOrigin) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid backend URL",
    };
  }
}

export function getBackendBaseUrl(): string {
  if (typeof window === "undefined") return "";
  try {
    const param = new URLSearchParams(window.location.search).get("backend");
    if (param !== null) {
      return normalizeBackendUrl(param);
    }
  } catch {
    // Ignore malformed query param and fall back to persisted backend
  }
  try {
    const stored = window.localStorage.getItem(BACKEND_STORAGE_KEY);
    return stored ? normalizeBackendUrl(stored) : "";
  } catch {
    return "";
  }
}

export function getBackendHistory(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(BACKEND_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const deduped: string[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      try {
        const norm = normalizeBackendUrl(item);
        if (norm && !deduped.includes(norm)) deduped.push(norm);
      } catch {
        // Ignore invalid history entries
      }
    }
    return deduped;
  } catch {
    return [];
  }
}

function recordBackendHistory(url: string): void {
  if (!url || typeof window === "undefined") return;
  try {
    const next = [url, ...getBackendHistory().filter((item) => item !== url)].slice(
      0,
      MAX_BACKEND_HISTORY
    );
    window.localStorage.setItem(BACKEND_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function setBackendBaseUrl(raw: string): string {
  const normalized = normalizeBackendUrl(raw);
  if (typeof window !== "undefined") {
    try {
      if (normalized) {
        window.localStorage.setItem(BACKEND_STORAGE_KEY, normalized);
        recordBackendHistory(normalized);
      } else {
        window.localStorage.removeItem(BACKEND_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota/privacy errors
    }

    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has("backend")) {
        if (normalized) {
          url.searchParams.set("backend", normalized);
        } else {
          url.searchParams.delete("backend");
        }
        window.history.replaceState(null, "", url.toString());
      }
    } catch {
      // Ignore history API errors
    }

    syncFontsStylesheet(normalized);
    window.dispatchEvent(new CustomEvent(BACKEND_CHANGED_EVENT, { detail: normalized }));
  }
  return normalized;
}

export function isRemoteBackend(): boolean {
  return Boolean(getBackendBaseUrl());
}

export function formatBackendLabel(baseUrl = getBackendBaseUrl()): string {
  if (!baseUrl) return "Local PC";
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

export function resolveBackendUrl(pathOrUrl: string, baseOverride?: string): string {
  if (!pathOrUrl) return pathOrUrl;
  if (/^(https?:|data:|blob:|ws:|wss:)/i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const base = baseOverride ?? getBackendBaseUrl();
  if (!base) return pathOrUrl;
  const suffix = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${base}${suffix}`;
}

export function resolveBackendWsUrl(pathWithQuery: string, baseOverride?: string): string {
  const base = baseOverride ?? getBackendBaseUrl();
  const suffix = pathWithQuery.startsWith("/") ? pathWithQuery : `/${pathWithQuery}`;
  if (base) {
    const wsBase = base.replace(/^https:/i, "wss:").replace(/^http:/i, "ws:");
    return `${wsBase}${suffix}`;
  }
  const proto =
    typeof window !== "undefined" && window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = typeof window !== "undefined" ? window.location.host : `127.0.0.1:${DEFAULT_BACKEND_PORT}`;
  return `${proto}//${host}${suffix}`;
}

export function withBackendQuery(pagePath: string, baseOverride?: string): string {
  const base = baseOverride ?? getBackendBaseUrl();
  if (!base) return pagePath;
  const sep = pagePath.includes("?") ? "&" : "?";
  return `${pagePath}${sep}backend=${encodeURIComponent(base)}`;
}

export function syncFontsStylesheet(baseOverride?: string): void {
  if (typeof document === "undefined") return;
  const href = resolveBackendUrl("/fonts.css", baseOverride);
  const el = document.getElementById("gc-backend-fonts") as HTMLLinkElement | null;
  if (el) {
    if (el.getAttribute("href") !== href) {
      el.setAttribute("href", href);
    }
    return;
  }
  const existing = document.querySelector('link[rel="stylesheet"][href$="/fonts.css"]');
  if (existing) {
    existing.id = "gc-backend-fonts";
    existing.setAttribute("href", href);
    return;
  }
  const link = document.createElement("link");
  link.id = "gc-backend-fonts";
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

export function subscribeBackendChange(cb: (baseUrl: string) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onCustom = (ev: Event) => {
    const detail = (ev as CustomEvent<string>).detail;
    cb(typeof detail === "string" ? detail : getBackendBaseUrl());
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === BACKEND_STORAGE_KEY) {
      const next = getBackendBaseUrl();
      syncFontsStylesheet(next);
      cb(next);
    }
  };
  window.addEventListener(BACKEND_CHANGED_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(BACKEND_CHANGED_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

export function useBackendUrl(): string {
  const [backendUrl, setBackendUrl] = useState<string>(() => getBackendBaseUrl());
  useEffect(() => {
    const sync = () => setBackendUrl(getBackendBaseUrl());
    sync();
    return subscribeBackendChange((next) => setBackendUrl(next));
  }, []);
  return backendUrl;
}

export async function testBackendConnection(raw: string): Promise<BackendHealthResult> {
  const validated = validateBackendUrl(raw);
  if (!validated.ok) {
    return { ok: false, url: raw.trim(), error: validated.error };
  }
  const targetOrigin = validated.url || (typeof window !== "undefined" ? window.location.origin : "");
  const healthUrl = `${targetOrigin}/api/health`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(healthUrl, { cache: "no-store", signal: controller.signal });
    if (!res.ok) {
      return { ok: false, url: targetOrigin, error: `HTTP ${res.status} from ${targetOrigin}` };
    }
    const data = await res.json();
    if (!data?.ok) {
      return { ok: false, url: targetOrigin, error: "Unexpected response (not a GloryCast backend)" };
    }
    return { ok: true, url: targetOrigin, stats: data.stats };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === "AbortError"
        ? `Timed out reaching ${targetOrigin}`
        : `Could not reach ${targetOrigin}`;
    return { ok: false, url: targetOrigin, error: msg };
  } finally {
    window.clearTimeout(timer);
  }
}
