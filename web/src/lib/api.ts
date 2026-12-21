import { resolveBackendUrl } from "./backend";

export function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  return fetch(resolveBackendUrl(url), init);
}

export async function apiGet<T>(url: string): Promise<T> {
  const res = await apiFetch(url);
  if (!res.ok) {
    throw new Error(await res.text());
  }
  return res.json();
}

export async function apiJson<T>(url: string, method: "POST" | "PUT" | "DELETE", body?: unknown): Promise<T> {
  const res = await apiFetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(await res.text());
  }
  return res.json();
}
