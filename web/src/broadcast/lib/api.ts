import { getBackendBaseUrl, resolveBackendUrl } from "../../lib/backend";
import type { ServerSnapshotMessage } from "../shared/types";

export function resolveBroadcastApiUrl(path: string): string {
  const rewritten = path.startsWith("/api/broadcast/")
    ? path
    : path.startsWith("/api/")
      ? `/api/broadcast/${path.slice(5)}`
      : path;
  return resolveBackendUrl(rewritten, getBackendBaseUrl());
}

export function resolveBroadcastAssetUrl(url: string): string {
  if (!url || /^(data:|blob:|https?:)/i.test(url)) return url;
  return resolveBackendUrl(url, getBackendBaseUrl());
}

export async function apiJson<T = ServerSnapshotMessage>(
  url: string,
  method: "GET" | "POST" | "PUT" | "DELETE" = "GET",
  body?: unknown
): Promise<T> {
  const res = await fetch(resolveBroadcastApiUrl(url), {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let errText = `HTTP ${res.status}`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) errText = data.error;
    } catch {
      // ignore non-json error
    }
    throw new Error(errText);
  }
  return (await res.json()) as T;
}
