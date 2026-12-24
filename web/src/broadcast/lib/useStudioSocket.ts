import { useCallback, useEffect, useRef, useState } from "react";
import { resolveBackendWsUrl, useBackendUrl } from "../../lib/backend";
import type { ServerSnapshotMessage } from "../shared/types";
import { resolveBroadcastApiUrl } from "./api";

export interface UseStudioSocketResult {
  snapshot: ServerSnapshotMessage | null;
  connected: boolean;
  serverOffsetMs: number;
  refreshSnapshot: () => Promise<void>;
  setSnapshot: (next: ServerSnapshotMessage) => void;
}

export function useStudioSocket(): UseStudioSocketResult {
  const backendUrl = useBackendUrl();
  const [snapshot, setRawSnapshot] = useState<ServerSnapshotMessage | null>(null);
  const [connected, setConnected] = useState(false);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const retryTimerRef = useRef<number | null>(null);

  const applySnapshot = useCallback((msg: ServerSnapshotMessage) => {
    setServerOffsetMs(msg.serverNowMs - Date.now());
    setRawSnapshot((prev) => ({
      ...msg,
      presets: msg.presets ?? prev?.presets ?? [],
      layerPresets: msg.layerPresets ?? prev?.layerPresets ?? [],
    }));
  }, []);

  const refreshSnapshot = useCallback(async () => {
    const res = await fetch(resolveBroadcastApiUrl("/api/state"), { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as ServerSnapshotMessage;
      applySnapshot(data);
    }
  }, [applySnapshot]);

  useEffect(() => {
    let disposed = false;
    let backoffMs = 500;

    refreshSnapshot().catch(() => {});

    const connect = () => {
      if (disposed) return;
      const wsUrl = resolveBackendWsUrl("/ws/broadcast", backendUrl);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        setConnected(true);
        backoffMs = 500;
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as ServerSnapshotMessage;
          if (data.type === "snapshot") {
            applySnapshot(data);
          }
        } catch {
          // Ignore malformed WS messages
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setConnected(false);
        retryTimerRef.current = window.setTimeout(() => {
          backoffMs = Math.min(5000, Math.round(backoffMs * 1.5));
          connect();
        }, backoffMs);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [applySnapshot, backendUrl, refreshSnapshot]);

  return { snapshot, connected, serverOffsetMs, refreshSnapshot, setSnapshot: applySnapshot };
}
