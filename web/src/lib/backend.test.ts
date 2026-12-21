// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BACKEND_STORAGE_KEY,
  formatBackendLabel,
  getBackendBaseUrl,
  normalizeBackendUrl,
  resolveBackendUrl,
  resolveBackendWsUrl,
  setBackendBaseUrl,
  validateBackendUrl,
  withBackendQuery,
} from "./backend";

describe("backend URL resolution", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/operator");
  });

  afterEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/operator");
  });

  it("normalizes bare IPs, hostnames, ports, and ws schemes", () => {
    expect(normalizeBackendUrl("")).toBe("");
    expect(normalizeBackendUrl("local")).toBe("");
    expect(normalizeBackendUrl("192.168.1.50", "http://127.0.0.1:50010")).toBe(
      "http://192.168.1.50:50010"
    );
    expect(normalizeBackendUrl("http://192.168.1.50/operator", "http://127.0.0.1:50010")).toBe(
      "http://192.168.1.50:50010"
    );
    expect(normalizeBackendUrl("studio-pc.local:50122", "http://127.0.0.1:50010")).toBe(
      "http://studio-pc.local:50122"
    );
    expect(normalizeBackendUrl("ws://192.168.1.50:50010", "http://127.0.0.1:50010")).toBe(
      "http://192.168.1.50:50010"
    );
    expect(normalizeBackendUrl("https://cast.example.org", "http://127.0.0.1:50010")).toBe(
      "https://cast.example.org"
    );
    expect(normalizeBackendUrl("http://127.0.0.1:50010", "http://127.0.0.1:50010")).toBe("");
  });

  it("rejects invalid backend strings", () => {
    const res = validateBackendUrl("not a valid host !!!");
    expect(res.ok).toBe(false);
  });

  it("resolves HTTP, media, and WS URLs for a remote backend", () => {
    setBackendBaseUrl("192.168.1.88");
    expect(getBackendBaseUrl()).toBe("http://192.168.1.88:50010");
    expect(formatBackendLabel()).toBe("192.168.1.88:50010");

    expect(resolveBackendUrl("/api/state")).toBe("http://192.168.1.88:50010/api/state");
    expect(resolveBackendUrl("/media/backgrounds/a.jpg")).toBe(
      "http://192.168.1.88:50010/media/backgrounds/a.jpg"
    );
    expect(resolveBackendUrl("https://cdn.example.com/bg.jpg")).toBe(
      "https://cdn.example.com/bg.jpg"
    );
    expect(resolveBackendWsUrl("/ws?role=operator")).toBe(
      "ws://192.168.1.88:50010/ws?role=operator"
    );
    expect(withBackendQuery("/projector")).toBe(
      "/projector?backend=http%3A%2F%2F192.168.1.88%3A50010"
    );
  });

  it("prefers ?backend= query param and resets cleanly on local", () => {
    window.localStorage.setItem(BACKEND_STORAGE_KEY, "http://192.168.1.10:50010");
    window.history.replaceState(null, "", "/projector?backend=192.168.1.99:50200");
    expect(getBackendBaseUrl()).toBe("http://192.168.1.99:50200");

    setBackendBaseUrl("local");
    expect(getBackendBaseUrl()).toBe("");
    expect(window.localStorage.getItem(BACKEND_STORAGE_KEY)).toBeNull();
    expect(window.location.search).toBe("");
  });
});
