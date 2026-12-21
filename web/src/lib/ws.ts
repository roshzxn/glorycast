import { useCallback, useEffect, useRef, useState } from "react";
import { resolveBackendUrl, resolveBackendWsUrl, useBackendUrl } from "./backend";
import type { LiveSnapshot, ScheduleItem } from "../types";

export interface UseLiveSocketOptions {
  onVoiceLevel?: (rms: number) => void;
}

export function useLiveSocket(
  role: string,
  queryExtra = "",
  enabled = true,
  skipInitialFetch = false,
  options?: UseLiveSocketOptions
) {
  const backendUrl = useBackendUrl();
  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null);
  const [schedule, setSchedule] = useState<ScheduleItem[] | null>(null);
  const [connected, setConnected] = useState(false);
  const [voiceRms, setVoiceRms] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const onVoiceLevelRef = useRef(options?.onVoiceLevel);
  onVoiceLevelRef.current = options?.onVoiceLevel;

  const fetchStateSnapshot = useCallback(async () => {
    try {
      const res = await fetch(resolveBackendUrl("/api/state", backendUrl), { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.snapshot) {
        setSnapshot(data.snapshot as LiveSnapshot);
      }
      if (Array.isArray(data?.schedule)) {
        setSchedule(data.schedule as ScheduleItem[]);
      }
    } catch {
      // Ignore transient offline bootstrap fetch failures
    }
  }, [backendUrl]);

  useEffect(() => {
    setSnapshot(null);
    setSchedule(null);
    setVoiceRms(0);
    setErrorMsg(null);
    if (!enabled) {
      setConnected(false);
      return;
    }
    let cancelled = false;
    let isWsOpen = false;
    let retryTimer: number | undefined;
    let pollTimer: number | undefined;
    let initialFetchTimer: number | undefined;
    let lastRmsUpdate = 0;
    let hiddenAt = 0;
    let receivedInitialWs = false;

    async function pullState() {
      if (cancelled) return;
      await fetchStateSnapshot();
    }

    function connect() {
      if (cancelled) return;
      const existing = wsRef.current;
      if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) {
        return;
      }

      const qs = new URLSearchParams({ role });
      if (queryExtra) {
        const extra = new URLSearchParams(queryExtra);
        extra.forEach((v, k) => qs.set(k, v));
      }
      const url = resolveBackendWsUrl(`/ws?${qs.toString()}`, backendUrl);
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) {
          isWsOpen = true;
          setConnected(true);
          setErrorMsg(null);
          if (retryTimer) {
            window.clearTimeout(retryTimer);
            retryTimer = undefined;
          }
        }
      };
      ws.onclose = (ev) => {
        if (!cancelled) {
          isWsOpen = false;
          setConnected(false);
          if (wsRef.current === ws) wsRef.current = null;
          if (ev.code === 1008) {
            setErrorMsg("Unauthorized remote session");
            return;
          }
          retryTimer = window.setTimeout(connect, 900);
        }
      };
      ws.onerror = () => {
        if (!cancelled) {
          isWsOpen = false;
          setConnected(false);
        }
      };
      ws.onmessage = (msg) => {
        if (cancelled) return;
        try {
          const parsed = JSON.parse(msg.data);
          if (parsed.event === "snapshot") {
            receivedInitialWs = true;
            setSnapshot(parsed as LiveSnapshot);
          } else if (parsed.event === "schedule_updated" && Array.isArray(parsed.schedule)) {
            setSchedule(parsed.schedule as ScheduleItem[]);
          } else if (parsed.event === "voice_level") {
            const now = performance.now();
            if (now - lastRmsUpdate >= 120) {
              lastRmsUpdate = now;
              const rms = parsed.rms ?? 0;
              if (onVoiceLevelRef.current) {
                onVoiceLevelRef.current(rms);
              } else {
                setVoiceRms(rms);
              }
            }
          } else if (parsed.event === "error") {
            setErrorMsg(parsed.message ?? "Server error");
          }
        } catch {
          // Ignore malformed frame
        }
      };
    }

    connect();

    // Only hit the 21 KB /api/state endpoint if WS hasn't delivered its initial snapshot quickly
    if (!skipInitialFetch) {
      initialFetchTimer = window.setTimeout(() => {
        if (!cancelled && !receivedInitialWs) {
          void pullState();
        }
      }, 350);
    }

    pollTimer = window.setInterval(() => {
      if (!cancelled && !isWsOpen) {
        void pullState();
      }
    }, 2000);

    const onVisibilityOrOnline = () => {
      if (cancelled) return;
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      // Mobile browsers often leave WebSockets half-open while screen-locked or backgrounded
      const sleptLong = hiddenAt > 0 && Date.now() - hiddenAt > 8000;
      hiddenAt = 0;
      const cur = wsRef.current;
      if (sleptLong || !cur || cur.readyState !== WebSocket.OPEN) {
        try {
          cur?.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
        isWsOpen = false;
        connect();
        void pullState();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityOrOnline);
    window.addEventListener("online", onVisibilityOrOnline);

    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (pollTimer) window.clearInterval(pollTimer);
      if (initialFetchTimer) window.clearTimeout(initialFetchTimer);
      document.removeEventListener("visibilitychange", onVisibilityOrOnline);
      window.removeEventListener("online", onVisibilityOrOnline);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [role, queryExtra, enabled, skipInitialFetch, backendUrl, fetchStateSnapshot]);

  const sendCommand = useCallback((payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  return {
    snapshot,
    schedule,
    connected,
    voiceRms,
    errorMsg,
    sendCommand,
    refreshState: fetchStateSnapshot,
  };
}
