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
    let retryTimer: number | undefined;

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
          setConnected(true);
          setErrorMsg(null);
        }
      };
      ws.onclose = (ev) => {
        if (!cancelled) {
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

    connect();
    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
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
