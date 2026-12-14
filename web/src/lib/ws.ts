import { useEffect, useRef, useState } from "react";
import type { LiveSnapshot } from "../types";

export function useLiveSocket(role: string, queryExtra = "", enabled = true) {
  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [voiceRms, setVoiceRms] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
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
        const res = await fetch("/api/state", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && data?.snapshot) {
          setSnapshot(data.snapshot as LiveSnapshot);
        }
      } catch {
        // Ignore transient offline bootstrap fetch failures
      }
    }

    function connect() {
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const host = window.location.host;
      const qs = new URLSearchParams({ role });
      if (queryExtra) {
        const extra = new URLSearchParams(queryExtra);
        extra.forEach((v, k) => qs.set(k, v));
      }
      const url = `${proto}//${host}/ws?${qs.toString()}`;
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
  }, [role, queryExtra, enabled]);

  function sendCommand(payload: Record<string, unknown>) {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  return { snapshot, connected, voiceRms, errorMsg, sendCommand };
}
