import { useEffect, useState } from "react";
import { Pause, Pin, Play, Square } from "lucide-react";
import { computeContactFrame, type ContactFrameState } from "../shared/timelines";
import type { ContactTrigger } from "../shared/types";

function useContactFrameClock(
  trigger: ContactTrigger | null,
  serverOffsetMs: number
): ContactFrameState {
  const [nowMs, setNowMs] = useState(() => Date.now() + serverOffsetMs);

  useEffect(() => {
    setNowMs(Date.now() + serverOffsetMs);
    if (!trigger || trigger.action === "pause" || trigger.action === "pin") {
      return;
    }
    const id = window.setInterval(() => {
      const next = Date.now() + serverOffsetMs;
      setNowMs(next);
      const frame = computeContactFrame(trigger, next);
      if (!frame.visible) {
        window.clearInterval(id);
      }
    }, 150);
    return () => window.clearInterval(id);
  }, [trigger, serverOffsetMs]);

  return computeContactFrame(trigger, nowMs);
}

export function ContactStatusPill({
  trigger,
  serverOffsetMs,
}: {
  trigger: ContactTrigger | null;
  serverOffsetMs: number;
}) {
  const frame = useContactFrameClock(trigger, serverOffsetMs);
  return (
    <span className={`pill-badge ${frame.visible ? "pill-warn" : "pill-idle"}`}>
      Contact {frame.visible ? frame.phase : "IDLE"}
    </span>
  );
}

export function ContactTransportControls({
  trigger,
  serverOffsetMs,
  activeContactId,
  onTrigger,
}: {
  trigger: ContactTrigger | null;
  serverOffsetMs: number;
  activeContactId: string;
  onTrigger: (
    itemId: string,
    action: "play" | "pause" | "resume" | "force_out" | "pin"
  ) => Promise<void>;
}) {
  const frame = useContactFrameClock(trigger, serverOffsetMs);

  return (
    <>
      <button
        type="button"
        className="btn btn-gold"
        onClick={() => onTrigger(activeContactId, "play")}
      >
        <Play size={14} /> Trigger Contact (No Loop)
      </button>

      {frame.visible &&
        (frame.phase === "PAUSED" ? (
          <button
            type="button"
            className="btn btn-live"
            onClick={() => onTrigger(activeContactId, "resume")}
          >
            <Play size={14} /> Resume Contact
          </button>
        ) : frame.phase !== "PINNED" ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onTrigger(activeContactId, "pause")}
          >
            <Pause size={14} /> Pause Contact
          </button>
        ) : null)}

      {frame.visible && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onTrigger(activeContactId, "force_out")}
        >
          Dismiss Contact
        </button>
      )}
    </>
  );
}

export function ContactPanelTransport({
  trigger,
  serverOffsetMs,
  activeId,
  onTriggerContact,
}: {
  trigger: ContactTrigger | null;
  serverOffsetMs: number;
  activeId: string;
  onTriggerContact: (
    itemId: string,
    action: "play" | "pause" | "resume" | "force_out" | "pin"
  ) => Promise<void>;
}) {
  const contactFrame = useContactFrameClock(trigger, serverOffsetMs);

  return (
    <div
      className="card-box"
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "10px",
        flexWrap: "wrap",
      }}
    >
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "14px", fontWeight: 700 }}>
            Contact No. Overlay
          </span>
          <span className="pill-badge pill-warn">NO LOOP • PLAY ONCE</span>
        </div>
        <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "3px" }}>
          {contactFrame.visible
            ? contactFrame.phase === "PINNED"
              ? "Pinned ON AIR — click Animate Out when done"
              : contactFrame.phase === "PAUSED"
                ? `Paused at ${contactFrame.elapsedSec.toFixed(1)}s / ${contactFrame.totalSec.toFixed(1)}s (${contactFrame.remainingHoldSec.toFixed(1)}s hold left)`
                : `Phase: ${contactFrame.phase} (${contactFrame.elapsedSec.toFixed(1)}s / ${contactFrame.totalSec.toFixed(1)}s)`
            : "Idle — stays hidden until triggered again"}
        </div>
      </div>

      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn-live"
          onClick={() => onTriggerContact(activeId, "play")}
        >
          <Play size={14} /> Play Once Now
        </button>
        {contactFrame.visible &&
          (contactFrame.phase === "PAUSED" ? (
            <button
              type="button"
              className="btn btn-live"
              onClick={() => onTriggerContact(activeId, "resume")}
            >
              <Play size={14} /> Resume
            </button>
          ) : contactFrame.phase !== "PINNED" ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onTriggerContact(activeId, "pause")}
            >
              <Pause size={14} /> Pause
            </button>
          ) : null)}
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onTriggerContact(activeId, "pin")}
          title="Show and keep visible while customizing"
        >
          <Pin size={14} /> Pin Live
        </button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={!contactFrame.visible}
          onClick={() => onTriggerContact(activeId, "force_out")}
        >
          <Square size={14} /> Animate Out
        </button>
      </div>
    </div>
  );
}
