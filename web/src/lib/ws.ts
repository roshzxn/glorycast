import { useEffect, useRef, useState } from "react";
import { resolveBackendUrl, resolveBackendWsUrl, useBackendUrl } from "./backend";
import type { LiveSnapshot, ScheduleItem } from "../types";

export function useLiveSocket(role: string, queryExtra = "", enabled = true) {
  const backendUrl = useBackendUrl();
  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null);
  const [schedule, setSchedule] = useState<ScheduleItem[] | null>(null);
  const [connected, setConnected] = useState(false);
  const [voiceRms, setVoiceRms] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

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

    async function fetchStateSnapshot() {
      try {
        const res = await fetch(resolveBackendUrl("/api/state", backendUrl), { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && data?.snapshot) {
          setSnapshot(data.snapshot as LiveSnapshot);
        }
        if (!cancelled && Array.isArray(data?.schedule)) {
          setSchedule(data.schedule as ScheduleItem[]);
        }
      } catch {
        // Ignore transient offline bootstrap fetch failures
      }
    }

    function connect() {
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
        }
      };
      ws.onclose = (ev) => {
        if (!cancelled) {
          isWsOpen = false;
          setConnected(false);
          if (ev.code === 1008) {
            setErrorMsg("Unauthorized remote session");
            return;
          }
          retryTimer = window.setTimeout(connect, 1500);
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
            setSnapshot(parsed as LiveSnapshot);
          } else if (parsed.event === "schedule_updated" && Array.isArray(parsed.schedule)) {
            setSchedule(parsed.schedule as ScheduleItem[]);
          } else if (parsed.event === "voice_level") {
            setVoiceRms(parsed.rms ?? 0);
          } else if (parsed.event === "error") {
            setErrorMsg(parsed.message ?? "Server error");
          }
        } catch {
          // Ignore malformed frame
        }
      };
    }

    void fetchStateSnapshot();
    connect();
    pollTimer = window.setInterval(() => {
      if (!cancelled && !isWsOpen) {
        void fetchStateSnapshot();
      }
    }, 2000);

    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (pollTimer) window.clearInterval(pollTimer);
      wsRef.current?.close();
    };
  }, [role, queryExtra, enabled, backendUrl]);

  function sendCommand(payload: Record<string, unknown>) {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  return { snapshot, schedule, connected, voiceRms, errorMsg, sendCommand };
}
