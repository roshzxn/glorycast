import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  Music,
  BookOpen,
  Radio,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { apiGet, apiJson } from "../lib/api";
import type {
  AudioDeviceInfo,
  DetectionCandidate,
  SttProviderKind,
  VoiceSettings,
  VoiceStatus,
} from "../types";

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function isSongCandidate(c: DetectionCandidate): boolean {
  return (
    c.kind === "song" ||
    c.match_kind === "song_title_match" ||
    c.match_kind === "song_lyric_match"
  );
}

function formatMatchKind(kind: DetectionCandidate["match_kind"]): string {
  switch (kind) {
    case "spoken_reference":
      return "Spoken Ref";
    case "phrase_match":
      return "Quote Match";
    case "song_title_match":
      return "Song Title";
    case "song_lyric_match":
      return "Lyric Match";
  }
}

export function VoiceDetectionDock({
  voice,
  voiceRms,
  voiceConfig,
  onSaveVoiceConfig,
  onSendCommand,
  onCandidateProjected,
}: {
  voice: VoiceStatus;
  voiceRms: number;
  voiceConfig: VoiceSettings;
  onSaveVoiceConfig: (next: VoiceSettings) => Promise<void>;
  onSendCommand: (cmd: Record<string, unknown>) => void;
  onCandidateProjected?: (candidate: DetectionCandidate) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [devices, setDevices] = useState<AudioDeviceInfo[]>([]);
  const [draft, setDraft] = useState<VoiceSettings>(voiceConfig);
  const [manualText, setManualText] = useState("");
  const [browserListening, setBrowserListening] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const recRef = useRef<SpeechRecLike | null>(null);

  useEffect(() => {
    setDraft(voiceConfig);
  }, [voiceConfig]);

  useEffect(() => {
    if (expanded) {
      refreshDevices();
    }
  }, [expanded]);

  useEffect(() => {
    return () => {
      recRef.current?.stop();
    };
  }, []);

  async function refreshDevices() {
    try {
      const list = await apiGet<AudioDeviceInfo[]>("/api/voice/devices");
      setDevices(list);
    } catch {
      // Ignore probe error
    }
  }

  async function startBackendMic() {
    setStatusMsg(null);
    try {
      await onSaveVoiceConfig(draft);
      const res = await apiJson<{ ok: boolean; device: string }>("/api/voice/start", "POST", draft);
      setStatusMsg(`Listening on ${res.device}`);
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : "Could not start audio capture");
    }
  }

  async function stopBackendMic() {
    await apiJson("/api/voice/stop", "POST");
    setStatusMsg("Microphone stopped");
  }

  function toggleBrowserSpeech() {
    if (browserListening) {
      recRef.current?.stop();
      setBrowserListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setStatusMsg("Browser Web Speech API not supported here; use PipeWire STT or transcript box.");
      return;
    }
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = draft.language_hint.split(",")[0]?.trim() || "en-US";
    rec.onresult = (ev) => {
      const len = ev.results.length;
      if (len === 0) return;
      const last = ev.results[len - 1];
      if (last && last[0]?.transcript) {
        apiJson("/api/voice/ingest", "POST", { text: last[0].transcript }).catch(() => {});
      }
    };
    rec.onerror = (ev) => {
      setStatusMsg(`Speech recognition: ${ev.error}`);
      setBrowserListening(false);
    };
    rec.onend = () => {
      setBrowserListening(false);
    };
    rec.start();
    recRef.current = rec;
    setBrowserListening(true);
    setStatusMsg("Browser Web Speech API active");
  }

  async function submitManualTranscript() {
    if (!manualText.trim()) return;
    await apiJson("/api/voice/ingest", "POST", { text: manualText.trim() });
    setManualText("");
  }

  async function acceptCandidate(c: DetectionCandidate) {
    try {
      await apiJson(`/api/voice/candidates/${encodeURIComponent(c.id)}/accept`, "POST");
    } catch {
      onSendCommand({
        action: "accept_voice_candidate",
        candidate_id: c.id,
      });
    }
    onCandidateProjected?.(c);
  }

  async function dismissCandidate(c: DetectionCandidate) {
    try {
      await apiJson(`/api/voice/candidates/${encodeURIComponent(c.id)}/dismiss`, "POST");
    } catch {
      onSendCommand({
        action: "dismiss_voice_candidate",
        candidate_id: c.id,
      });
    }
  }

  const rmsPercent = Math.min(100, Math.round(voiceRms * 500));
  const topCandidate = voice.candidates[0];
  const topIsSong = topCandidate ? isSongCandidate(topCandidate) : false;

  return (
    <div
      className="shrink-0"
      style={{
        backgroundColor: "var(--gc-panel)",
        borderTop: "1px solid var(--gc-border)",
        color: "var(--gc-text)",
      }}
    >
      {/* Compact Always-Visible Bar */}
      <div className="px-3 py-1.5 d-flex flex-wrap align-items-center justify-content-between gap-2 small">
        <div className="d-flex align-items-center gap-2 min-w-0">
          <button
            type="button"
            id="vd-toggle-dock"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="btn btn-link btn-sm p-0 text-decoration-none d-inline-flex align-items-center gap-1.5 fw-semibold"
            style={{ color: "var(--bs-link-color)" }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Voice AI Song &amp; Verse Detection</span>
            {expanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>

          <span
            className="px-2 py-0.5 rounded-pill d-inline-flex align-items-center gap-1 gc-tabular"
            style={{
              fontSize: "0.7rem",
              fontWeight: 600,
              backgroundColor:
                voice.listening || browserListening
                  ? "var(--gc-success-soft)"
                  : "var(--gc-elevated)",
              color: voice.listening || browserListening ? "#6ee7b7" : "var(--gc-muted)",
              border:
                voice.listening || browserListening
                  ? "1px solid rgba(16, 185, 129, 0.4)"
                  : "1px solid var(--gc-border)",
            }}
          >
            <Radio className="w-3 h-3" />
            {browserListening
              ? "Web Speech"
              : voice.listening
                ? `Mic: ${voice.device_name || "Active"}`
                : "Idle"}
          </span>

          {/* RMS Level Bar */}
          <div
            className="rounded-pill overflow-hidden"
            style={{
              width: 72,
              height: 6,
              backgroundColor: "var(--gc-elevated)",
              border: "1px solid var(--gc-border)",
            }}
            title="Input level"
          >
            <div
              className="h-100"
              style={{
                width: `${rmsPercent}%`,
                backgroundColor: "var(--gc-success)",
                transition: "width 100ms ease",
              }}
            />
          </div>

          {voice.last_transcript && (
            <span
              className="d-none d-md-inline text-truncate"
              style={{ maxWidth: 260, color: "var(--gc-muted)", fontSize: "0.75rem" }}
              title={voice.last_transcript}
            >
              "{voice.last_transcript}"
            </span>
          )}
        </div>

        {/* Top Candidate Quick Pill + Controls */}
        <div className="d-flex align-items-center gap-2 flex-wrap">
          {topCandidate && (
            <div
              className="d-flex align-items-center gap-1.5 px-2 py-0.5 rounded-2"
              style={{
                backgroundColor: "var(--gc-elevated)",
                border: "1px solid var(--gc-border-strong)",
              }}
            >
              <span
                className="badge d-inline-flex align-items-center gap-1"
                style={{
                  fontSize: "0.62rem",
                  backgroundColor: topIsSong ? "var(--gc-warm-soft)" : "var(--gc-accent-soft)",
                  color: topIsSong ? "#fcd34d" : "var(--bs-link-color)",
                  border: topIsSong
                    ? "1px solid rgba(245, 158, 11, 0.4)"
                    : "1px solid var(--gc-accent-ring)",
                }}
              >
                {topIsSong ? <Music className="w-2.5 h-2.5" /> : <BookOpen className="w-2.5 h-2.5" />}
                {topIsSong ? "SONG" : "VERSE"}
              </span>
              <span className="fw-semibold vv-script-bold" style={{ fontSize: "0.78rem" }}>
                {topCandidate.ref_label}
              </span>
              <span
                className="badge gc-tabular"
                style={{
                  fontSize: "0.65rem",
                  backgroundColor: "var(--gc-panel)",
                  color: "var(--gc-muted)",
                  border: "1px solid var(--gc-border)",
                }}
              >
                {Math.round(topCandidate.confidence * 100)}%
              </span>
              <button
                type="button"
                onClick={() => acceptCandidate(topCandidate)}
                className="btn btn-success btn-sm py-0 px-2 d-inline-flex align-items-center gap-1"
                style={{ fontSize: "0.72rem" }}
              >
                <Check className="w-3 h-3" /> Project
              </button>
              <button
                type="button"
                onClick={() => dismissCandidate(topCandidate)}
                className="btn btn-outline-secondary btn-sm py-0 px-1"
                aria-label="Dismiss top candidate"
                title="Dismiss"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {voice.candidates.length > 0 && (
            <span className="badge text-bg-primary gc-tabular">
              {voice.candidates.length} queued
            </span>
          )}

          <button
            type="button"
            id="vd-mic-toggle"
            onClick={voice.listening ? stopBackendMic : startBackendMic}
            className={`btn btn-sm d-inline-flex align-items-center gap-1 py-0.5 px-2 ${
              voice.listening ? "btn-danger" : "btn-secondary"
            }`}
            style={{ fontSize: "0.75rem" }}
          >
            {voice.listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            {voice.listening ? "Stop" : "Start Mic"}
          </button>
        </div>
      </div>

      {/* Expanded Voice Panel */}
      {expanded && (
        <div
          className="p-3"
          style={{
            backgroundColor: "var(--gc-bg)",
            borderTop: "1px solid var(--gc-border)",
          }}
        >
          <div className="row g-3">
            {/* Audio & STT Config */}
            <div className="col-12 col-lg-5 d-flex flex-column gap-2 small">
              <div className="d-flex align-items-center gap-2">
                <select
                  id="vd-input-device"
                  aria-label="Voice Audio Input Device"
                  value={draft.input_device || ""}
                  onChange={(e) => setDraft({ ...draft, input_device: e.target.value || null })}
                  className="form-select form-select-sm flex-grow-1"
                >
                  <option value="">Default Input Device</option>
                  {devices.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.name} {d.is_default ? "(Default)" : ""}{" "}
                      {d.is_monitor_hint ? "[Monitor]" : ""}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  id="vd-refresh-devices"
                  aria-label="Refresh audio devices"
                  onClick={refreshDevices}
                  className="btn btn-secondary btn-sm"
                  title="Refresh audio devices"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="row g-2">
                <div className="col-6">
                  <label htmlFor="vd-stt-provider" className="form-label mb-1" style={{ fontSize: "0.72rem", color: "var(--gc-muted)" }}>
                    STT Provider
                  </label>
                  <select
                    id="vd-stt-provider"
                    value={draft.provider}
                    onChange={(e) =>
                      setDraft({ ...draft, provider: e.target.value as SttProviderKind })
                    }
                    className="form-select form-select-sm"
                  >
                    <option value="transcript_only">Transcript / Web Speech</option>
                    <option value="whisper_local_cli">Local whisper-cli</option>
                    <option value="open_ai_compatible">OpenAI / Groq Whisper API</option>
                  </select>
                </div>
                <div className="col-6">
                  <label htmlFor="vd-model-name" className="form-label mb-1" style={{ fontSize: "0.72rem", color: "var(--gc-muted)" }}>
                    Model / Binary
                  </label>
                  <input
                    id="vd-model-name"
                    value={draft.model_name}
                    onChange={(e) => setDraft({ ...draft, model_name: e.target.value })}
                    placeholder="whisper-1 or ggml-base.bin"
                    className="form-control form-control-sm"
                  />
                </div>
              </div>

              {draft.provider !== "transcript_only" && (
                <div className="row g-2">
                  <div className="col-6">
                    <input
                      id="vd-api-endpoint"
                      aria-label="STT API Endpoint or Binary Path"
                      value={draft.api_endpoint}
                      onChange={(e) => setDraft({ ...draft, api_endpoint: e.target.value })}
                      placeholder="Endpoint or whisper-cli path"
                      className="form-control form-control-sm"
                    />
                  </div>
                  <div className="col-6">
                    <input
                      id="vd-api-key"
                      aria-label="STT API Key"
                      type="password"
                      value={draft.api_key}
                      onChange={(e) => setDraft({ ...draft, api_key: e.target.value })}
                      placeholder="API Key (if required)"
                      className="form-control form-control-sm"
                    />
                  </div>
                </div>
              )}

              <div className="d-flex flex-wrap align-items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={startBackendMic}
                  className="btn btn-success btn-sm"
                >
                  Save &amp; Start PipeWire Capture
                </button>
                <button
                  type="button"
                  onClick={toggleBrowserSpeech}
                  className={`btn btn-sm ${browserListening ? "btn-warning" : "btn-primary"}`}
                >
                  {browserListening ? "Stop Browser Mic" : "Use Browser Mic (Web Speech)"}
                </button>
                {statusMsg && (
                  <span style={{ color: "var(--gc-muted)", fontSize: "0.75rem" }}>{statusMsg}</span>
                )}
              </div>
            </div>

            {/* Manual Test & Candidate Queue */}
            <div className="col-12 col-lg-7 d-flex flex-column gap-2 small">
              <div className="d-flex gap-2">
                <input
                  id="vd-manual-transcript"
                  aria-label="Spoken sermon or song transcript"
                  value={manualText}
                  onChange={(e) => setManualText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submitManualTranscript()}
                  placeholder={`Type or paste spoken cue (e.g. "John 3:16", "Let's sing Amazing Grace", or lyric phrase)`}
                  className="form-control form-control-sm flex-grow-1"
                />
                <button
                  type="button"
                  id="vd-detect-btn"
                  onClick={submitManualTranscript}
                  className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1 text-nowrap"
                >
                  <Send className="w-3.5 h-3.5" /> Detect
                </button>
                <button
                  type="button"
                  id="vd-clear-btn"
                  aria-label="Clear candidate queue"
                  onClick={() => apiJson("/api/voice/clear", "POST")}
                  className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center"
                  title="Clear candidate queue"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="overflow-y-auto d-flex flex-column gap-1.5 pe-1" style={{ maxHeight: 152 }}>
                {voice.candidates.length === 0 ? (
                  <div
                    className="py-3 text-center rounded gc-elevated"
                    style={{ color: "var(--gc-muted)" }}
                  >
                    No song or verse candidates yet. Speak a Bible reference, song title, or lyric
                    phrase, or test a snippet above.
                  </div>
                ) : (
                  voice.candidates.map((c) => {
                    const isSong = isSongCandidate(c);
                    return (
                      <div
                        key={c.id}
                        className="gc-elevated p-2 d-flex align-items-center justify-content-between gap-3"
                      >
                        <div className="min-w-0 flex-grow-1">
                          <div className="d-flex align-items-center gap-2 flex-wrap">
                            <span
                              className="badge d-inline-flex align-items-center gap-1"
                              style={{
                                fontSize: "0.62rem",
                                backgroundColor: isSong
                                  ? "var(--gc-warm-soft)"
                                  : "var(--gc-accent-soft)",
                                color: isSong ? "#fcd34d" : "var(--bs-link-color)",
                                border: isSong
                                  ? "1px solid rgba(245, 158, 11, 0.4)"
                                  : "1px solid var(--gc-accent-ring)",
                              }}
                            >
                              {isSong ? (
                                <Music className="w-2.5 h-2.5" />
                              ) : (
                                <BookOpen className="w-2.5 h-2.5" />
                              )}
                              {isSong ? "SONG" : "VERSE"}
                            </span>
                            <span
                              className="fw-bold vv-script-bold"
                              style={{ color: "var(--gc-text)" }}
                            >
                              {c.ref_label}
                            </span>
                            <span
                              className="badge gc-tabular"
                              style={{
                                fontSize: "0.65rem",
                                backgroundColor: "var(--gc-panel)",
                                color: "var(--gc-muted)",
                                border: "1px solid var(--gc-border)",
                              }}
                            >
                              {formatMatchKind(c.match_kind)} &bull;{" "}
                              {Math.round(c.confidence * 100)}%
                            </span>
                          </div>
                          {c.preview_text && (
                            <div
                              className="text-truncate tamil-readable mt-0.5"
                              style={{ color: "var(--gc-muted)", fontSize: "0.78rem" }}
                            >
                              {c.preview_text}
                            </div>
                          )}
                        </div>
                        <div className="d-flex align-items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => acceptCandidate(c)}
                            className="btn btn-success btn-sm py-0.5 px-2.5"
                          >
                            Project
                          </button>
                          <button
                            type="button"
                            onClick={() => dismissCandidate(c)}
                            className="btn btn-outline-secondary btn-sm py-0.5 px-2"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
