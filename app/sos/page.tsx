"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CloudOff,
  Loader2,
  LocateFixed,
  MapPin,
  Mic,
  MicOff,
  Minus,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Wifi,
  WifiOff,
} from "lucide-react";
import { ANCHORS } from "@/lib/corridor-data";
import type { AiSource, PriorityLevel, SosAlert } from "@/lib/types";

const OFFLINE_QUEUE_KEY = "aquagrid_offline_sos";

const EMERGENCY_CHIPS = [
  "ছাদে আটকে আছি",
  "রোগী / অসুস্থ",
  "গর্ভবতী মা / বাচ্চা",
  "খাবার ও পানি নেই",
  "নৌকা দরকার",
  "Bus / vehicle stranded",
] as const;

interface CorridorPreset {
  id: string;
  label: string;
  subLabel: string;
  coordinates: [number, number]; // [lng, lat]
  areaLabel: string;
}

const CORRIDOR_PRESETS: CorridorPreset[] = [
  {
    id: "sylhet-surma-bank",
    label: "Sylhet Surma Bank",
    subLabel: "Keane Bridge",
    coordinates: ANCHORS.keaneBridge,
    areaLabel: "Sylhet Surma Bank (Keane Bridge)",
  },
  {
    id: "chhatak-bazar",
    label: "Chhatak Bazar",
    subLabel: "River Depot",
    coordinates: ANCHORS.chhatakBazar,
    areaLabel: "Chhatak Bazar, Sunamganj",
  },
  {
    id: "sunamganj-town",
    label: "Sunamganj Town",
    subLabel: "Elevated Hub",
    coordinates: ANCHORS.sunamganjTown,
    areaLabel: "Sunamganj Town",
  },
];

interface QueuedSosPayload {
  id: string;
  queuedAt: string;
  name?: string;
  phone?: string;
  message: string;
  headcount: number;
  lng: number;
  lat: number;
  areaLabel: string;
  source: "citizen";
}

type SpeechLocale = "bn-BD" | "en-US";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((ev: Event) => void) | null;
  onend: ((ev: Event) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

function getSpeechConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as WindowWithSpeech;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function readOfflineQueue(): QueuedSosPayload[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedSosPayload =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as QueuedSosPayload).id === "string" &&
        typeof (item as QueuedSosPayload).message === "string" &&
        typeof (item as QueuedSosPayload).lng === "number" &&
        typeof (item as QueuedSosPayload).lat === "number"
    );
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: QueuedSosPayload[]): void {
  if (typeof window === "undefined") return;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function priorityStyle(priority: PriorityLevel): {
  badge: string;
  bar: string;
  border: string;
} {
  if (priority === "CRITICAL") {
    return {
      badge: "bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40",
      bar: "bg-[#EF4444]",
      border: "border-[#EF4444]/35",
    };
  }
  if (priority === "HIGH") {
    return {
      badge: "bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/40",
      bar: "bg-[#F59E0B]",
      border: "border-[#F59E0B]/35",
    };
  }
  return {
    badge: "bg-[#22D3EE]/15 text-[#22D3EE] border-[#22D3EE]/40",
    bar: "bg-[#22D3EE]",
    border: "border-[#22D3EE]/35",
  };
}

function aiSourceLabel(aiSource: AiSource): string {
  return aiSource === "gemini" ? "Gemini" : "Rule Fallback";
}

function formatCoord(value: number, pos: string, neg: string): string {
  const dir = value >= 0 ? pos : neg;
  return `${Math.abs(value).toFixed(5)}° ${dir}`;
}

export default function CitizenSosPage() {
  // Connection & offline queue
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [queue, setQueue] = useState<QueuedSosPayload[]>([]);
  const [isFlushing, setIsFlushing] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Form state
  const [message, setMessage] = useState<string>("");
  const [headcount, setHeadcount] = useState<number>(1);
  const [name, setName] = useState<string>("");
  const [phone, setPhone] = useState<string>("");

  // Location state (defaults to Sylhet Surma Bank anchor)
  const [coords, setCoords] = useState<[number, number]>(ANCHORS.keaneBridge);
  const [areaLabel, setAreaLabel] = useState<string>(
    CORRIDOR_PRESETS[0].areaLabel
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(
    CORRIDOR_PRESETS[0].id
  );
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Voice-to-text state
  const [speechSupported, setSpeechSupported] = useState<boolean>(false);
  const [speechLocale, setSpeechLocale] = useState<SpeechLocale>("bn-BD");
  const [isListening, setIsListening] = useState<boolean>(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Submission & receipt state
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SosAlert | null>(null);

  const flushingRef = useRef<boolean>(false);

  const postSosPayload = useCallback(
    async (
      payload: Omit<QueuedSosPayload, "id" | "queuedAt">
    ): Promise<
      | { kind: "ok"; alert: SosAlert }
      | { kind: "http_error"; message: string }
      | { kind: "network_error" }
    > => {
      try {
        const res = await fetch("/api/sos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: payload.name,
            phone: payload.phone,
            message: payload.message,
            headcount: payload.headcount,
            lng: payload.lng,
            lat: payload.lat,
            areaLabel: payload.areaLabel,
            source: "citizen",
          }),
        });

        if (res.status === 201 || res.ok) {
          const data = (await res.json()) as { alert: SosAlert };
          return { kind: "ok", alert: data.alert };
        }

        let errMsg = `Server returned status ${res.status}.`;
        try {
          const errData = (await res.json()) as { error?: string };
          if (errData.error) errMsg = errData.error;
        } catch {
          // Keep default error message
        }
        return { kind: "http_error", message: errMsg };
      } catch {
        return { kind: "network_error" };
      }
    },
    []
  );

  const flushOfflineQueue = useCallback(async () => {
    if (flushingRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    const current = readOfflineQueue();
    if (current.length === 0) return;

    flushingRef.current = true;
    setIsFlushing(true);
    setSyncNotice(null);

    const remaining: QueuedSosPayload[] = [];
    let syncedCount = 0;

    for (const item of current) {
      const result = await postSosPayload({
        name: item.name,
        phone: item.phone,
        message: item.message,
        headcount: item.headcount,
        lng: item.lng,
        lat: item.lat,
        areaLabel: item.areaLabel,
        source: "citizen",
      });

      if (result.kind === "ok") {
        syncedCount += 1;
      } else if (result.kind === "network_error") {
        remaining.push(item);
      } else {
        // Drop invalid 4xx payloads only if unrecoverable; keep others
        remaining.push(item);
      }
    }

    writeOfflineQueue(remaining);
    setQueue(remaining);
    setIsFlushing(false);
    flushingRef.current = false;

    if (syncedCount > 0) {
      setSyncNotice(
        syncedCount === 1
          ? "1 queued SOS synced to Command Center."
          : `${syncedCount} queued SOS alerts synced to Command Center.`
      );
    }
  }, [postSosPayload]);

  // Initial client-side hydration: online status, queue, speech recognition check
  useEffect(() => {
    setIsOnline(navigator.onLine);
    setQueue(readOfflineQueue());
    setSpeechSupported(getSpeechConstructor() !== null);

    const handleOnline = () => {
      setIsOnline(true);
      void flushOfflineQueue();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore abort errors on unmount
        }
        recognitionRef.current = null;
      }
    };
  }, [flushOfflineQueue]);

  // Auto-hide sync confirmation after 6s
  useEffect(() => {
    if (!syncNotice) return;
    const timer = window.setTimeout(() => setSyncNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [syncNotice]);

  const handleChipToggle = (chip: string) => {
    setSubmitError(null);
    setMessage((prev) => {
      const trimmed = prev.trim();
      if (trimmed.includes(chip)) return prev;
      return trimmed.length === 0 ? chip : `${trimmed}, ${chip}`;
    });
  };

  const handleStepHeadcount = (delta: number) => {
    setHeadcount((prev) => Math.min(100, Math.max(1, prev + delta)));
  };

  const handlePresetSelect = (preset: CorridorPreset) => {
    setCoords(preset.coordinates);
    setAreaLabel(preset.areaLabel);
    setSelectedPresetId(preset.id);
    setGpsError(null);
    setGpsStatus(`Preset selected: ${preset.label}`);
  };

  const handleUseGps = () => {
    setGpsError(null);
    setGpsStatus(null);

    if (typeof window === "undefined") return;

    const isLocalhost =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!window.isSecureContext && !isLocalhost) {
      setGpsError(
        "GPS requires HTTPS on mobile browsers. Tap a corridor preset below instead."
      );
      return;
    }

    if (!("geolocation" in navigator)) {
      setGpsError(
        "Geolocation is not supported on this device. Tap a corridor preset below."
      );
      return;
    }

    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lng = Number(position.coords.longitude.toFixed(5));
        const lat = Number(position.coords.latitude.toFixed(5));
        const acc = Math.round(position.coords.accuracy);
        setCoords([lng, lat]);
        setAreaLabel("GPS Device Location");
        setSelectedPresetId(null);
        setGpsStatus(`GPS locked (±${acc}m accuracy)`);
        setGpsLoading(false);
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            "Location permission denied. Enable GPS or choose a corridor preset below."
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsError(
            "GPS signal unavailable. Please select the nearest corridor preset below."
          );
        } else {
          setGpsError(
            "GPS request timed out. Try again or tap a corridor preset below."
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 10000,
      }
    );
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setIsListening(false);
  };

  const handleToggleMic = () => {
    setSpeechError(null);

    if (isListening) {
      stopListening();
      return;
    }

    const SpeechCtor = getSpeechConstructor();
    if (!SpeechCtor) {
      setSpeechSupported(false);
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = speechLocale;
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsListening(true);
        setSpeechError(null);
      };

      recognition.onresult = (event) => {
        let transcript = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result && result[0] && result[0].transcript) {
            transcript += result[0].transcript;
          }
        }
        const cleaned = transcript.trim();
        if (cleaned) {
          setMessage((prev) => {
            const trimmed = prev.trim();
            return trimmed.length === 0 ? cleaned : `${trimmed} ${cleaned}`;
          });
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === "not-allowed") {
          setSpeechError("Microphone permission denied.");
        } else if (event.error === "network") {
          setSpeechError("Voice recognition needs a network connection.");
        } else if (event.error === "language-not-supported") {
          setSpeechError(
            `${speechLocale} voice input is not supported on this browser.`
          );
        } else if (event.error !== "no-speech" && event.error !== "aborted") {
          setSpeechError("Voice input stopped unexpectedly. Please type instead.");
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setSpeechError("Could not start microphone. Please type your message.");
    }
  };

  const enqueuePayload = (
    payload: Omit<QueuedSosPayload, "id" | "queuedAt">
  ) => {
    const newItem: QueuedSosPayload = {
      ...payload,
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      queuedAt: new Date().toISOString(),
    };
    const nextQueue = [...readOfflineQueue(), newItem];
    writeOfflineQueue(nextQueue);
    setQueue(nextQueue);
    setMessage("");
    setSyncNotice(
      "Saved on device. Will auto-send as soon as connection returns."
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSyncNotice(null);

    if (isListening) stopListening();

    const trimmedMsg = message.trim();
    if (!trimmedMsg) {
      setSubmitError("Describe your emergency or tap a quick chip above.");
      return;
    }

    const payload: Omit<QueuedSosPayload, "id" | "queuedAt"> = {
      name: name.trim() || undefined,
      phone: phone.trim() || undefined,
      message: trimmedMsg,
      headcount,
      lng: coords[0],
      lat: coords[1],
      areaLabel,
      source: "citizen",
    };

    if (!navigator.onLine) {
      enqueuePayload(payload);
      return;
    }

    setIsSubmitting(true);
    const result = await postSosPayload(payload);
    setIsSubmitting(false);

    if (result.kind === "ok") {
      setReceipt(result.alert);
      return;
    }

    if (result.kind === "network_error") {
      enqueuePayload(payload);
      return;
    }

    setSubmitError(result.message);
  };

  const handleResetReceipt = () => {
    setReceipt(null);
    setMessage("");
    setHeadcount(1);
    setSubmitError(null);
    setSpeechError(null);
  };

  return (
    <div className="min-h-screen bg-[#050A12] text-[#F1F5F9]">
      {/* Slim Header */}
      <header className="sticky top-0 z-30 border-b border-slate-400/15 bg-[#0A111D]/92 backdrop-blur-sm">
        <div className="mx-auto flex h-12 max-w-md items-center justify-between gap-2 px-3">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded border border-[#EF4444]/40 bg-[#EF4444]/15">
              <ShieldAlert
                className="h-3.5 w-3.5 text-[#EF4444]"
                strokeWidth={1.75}
              />
            </span>
            <span className="text-sm font-semibold tracking-tight text-[#F1F5F9]">
              AquaGrid
            </span>
            <span className="rounded border border-[#EF4444]/30 bg-[#EF4444]/10 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#EF4444]">
              SOS
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em] ${
                isOnline
                  ? "border-[#10B981]/35 bg-[#10B981]/10 text-[#10B981]"
                  : "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]"
              }`}
            >
              {isOnline ? (
                <Wifi className="h-3 w-3" strokeWidth={1.75} />
              ) : (
                <WifiOff className="h-3 w-3" strokeWidth={1.75} />
              )}
              {isOnline ? "Online" : "Offline"}
            </span>

            <Link
              href="/"
              className="inline-flex min-h-[36px] items-center gap-1 rounded border border-slate-400/15 bg-[#101A2B]/80 px-2.5 text-[11px] font-medium text-[#94A3B8] transition-colors hover:border-slate-400/30 hover:text-[#F1F5F9]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Command Map</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Single-Column Mobile Container */}
      <main className="mx-auto w-full max-w-md px-3 py-4 pb-10 space-y-3">
        {/* Offline Queue Banner */}
        {queue.length > 0 && (
          <div className="rounded-md border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CloudOff
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]"
                  strokeWidth={1.75}
                />
                <div>
                  <p className="font-mono text-xs font-semibold tabular-nums text-[#F59E0B]">
                    Queued Offline ({queue.length})
                  </p>
                  <p className="text-[11px] text-[#94A3B8]">
                    Stored locally. Will auto-flush when online.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void flushOfflineQueue()}
                disabled={isFlushing || !isOnline}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded border border-[#F59E0B]/45 bg-[#F59E0B]/20 px-3 text-xs font-medium text-[#F59E0B] transition-colors hover:bg-[#F59E0B]/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isFlushing ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                />
                <span>{isFlushing ? "Syncing" : "Retry Now"}</span>
              </button>
            </div>
          </div>
        )}

        {/* Sync Confirmation Notice */}
        {syncNotice && (
          <div className="flex items-center gap-2 rounded-md border border-[#10B981]/35 bg-[#10B981]/10 px-3 py-2.5 text-xs text-[#10B981]">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{syncNotice}</span>
          </div>
        )}

        {/* Receipt View (after 201 response) */}
        {receipt ? (
          <section className="overflow-hidden rounded-lg border border-slate-400/15 bg-[#0A111D]/92">
            <div
              className={`h-1 w-full ${priorityStyle(receipt.priority).bar}`}
            />
            <div className="space-y-4 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-[#10B981]">
                    <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em]">
                      SOS Received by Command
                    </span>
                  </div>
                  <h1 className="text-base font-semibold tracking-tight text-[#F1F5F9]">
                    Rescue Triage Confirmed
                  </h1>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center rounded border px-2 py-1 font-mono text-xs font-semibold tracking-wide ${
                    priorityStyle(receipt.priority).badge
                  }`}
                >
                  {receipt.priority}
                </span>
              </div>

              {/* Metrics Strip */}
              <div className="grid grid-cols-2 divide-x divide-slate-400/15 rounded-md border border-slate-400/15 bg-[#050A12]">
                <div className="p-3">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-[#64748B]">
                    Urgency Score
                  </p>
                  <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#F1F5F9]">
                    {receipt.urgencyScore}
                    <span className="text-xs font-normal text-[#64748B]">
                      /100
                    </span>
                  </p>
                </div>
                <div className="p-3">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-[#64748B]">
                    Triage Engine
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <Sparkles
                      className={`h-3.5 w-3.5 ${
                        receipt.aiSource === "gemini"
                          ? "text-[#22D3EE]"
                          : "text-[#F59E0B]"
                      }`}
                      strokeWidth={1.75}
                    />
                    <span
                      className={`text-xs font-semibold ${
                        receipt.aiSource === "gemini"
                          ? "text-[#22D3EE]"
                          : "text-[#F59E0B]"
                      }`}
                    >
                      {aiSourceLabel(receipt.aiSource)}
                    </span>
                  </div>
                </div>
              </div>

              {/* AI Summary */}
              <div className="space-y-1.5 border-t border-slate-400/10 pt-3">
                <p className="text-[10px] uppercase tracking-[0.12em] text-[#64748B]">
                  English AI Summary
                </p>
                <p className="text-sm leading-relaxed text-[#F1F5F9]">
                  {receipt.summary}
                </p>
              </div>

              {/* Needs Chips */}
              {receipt.needs.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-[#64748B]">
                    Identified Needs
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {receipt.needs.map((need) => (
                      <span
                        key={need}
                        className="rounded border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-2 py-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[#22D3EE]"
                      >
                        {need}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Submitted Coordinates */}
              <div className="rounded-md border border-slate-400/15 bg-[#050A12] p-3">
                <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-[#64748B]">
                  <MapPin
                    className="h-3.5 w-3.5 text-[#22D3EE]"
                    strokeWidth={1.75}
                  />
                  <span>Submitted Location</span>
                </div>
                <p className="mt-1 text-xs font-medium text-[#F1F5F9]">
                  {receipt.areaLabel}
                </p>
                <p className="mt-0.5 font-mono text-xs tabular-nums text-[#22D3EE]">
                  {formatCoord(receipt.location.coordinates[1], "N", "S")},{" "}
                  {formatCoord(receipt.location.coordinates[0], "E", "W")}
                </p>
                <p className="mt-1 font-mono text-[11px] tabular-nums text-[#64748B]">
                  People: {receipt.headcount} · Ref: {receipt._id.slice(0, 12)}
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleResetReceipt}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-slate-400/20 bg-[#101A2B] px-4 text-sm font-medium text-[#F1F5F9] transition-colors hover:border-slate-400/35 hover:bg-[#101A2B]/80"
                >
                  <Send className="h-4 w-4 text-[#22D3EE]" strokeWidth={1.75} />
                  <span>Send Another SOS</span>
                </button>
                <Link
                  href="/"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-slate-400/15 px-4 text-xs font-medium text-[#94A3B8] transition-colors hover:text-[#F1F5F9]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Return to Command Map</span>
                </Link>
              </div>
            </div>
          </section>
        ) : (
          /* SOS Submission Form */
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {/* Title Block */}
            <div className="px-0.5">
              <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#64748B]">
                Sylhet–Chhatak–Sunamganj Corridor
              </p>
              <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-[#F1F5F9]">
                Emergency Citizen SOS
              </h1>
            </div>

            {/* Quick Emergency Chips */}
            <section className="rounded-lg border border-slate-400/15 bg-[#0A111D]/92 p-3">
              <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.12em] text-[#94A3B8]">
                Quick Emergency Tags
              </p>
              <div className="grid grid-cols-2 gap-2">
                {EMERGENCY_CHIPS.map((chip) => {
                  const isAdded = message.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleChipToggle(chip)}
                      className={`font-bangla flex min-h-[44px] items-center justify-center rounded border px-2.5 py-2 text-center text-[13px] font-medium leading-tight transition-colors ${
                        isAdded
                          ? "border-[#22D3EE]/50 bg-[#22D3EE]/15 text-[#22D3EE]"
                          : "border-slate-400/15 bg-[#101A2B]/70 text-[#F1F5F9] hover:border-slate-400/30 hover:bg-[#101A2B]"
                      }`}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Message + Voice-to-Text */}
            <section className="rounded-lg border border-slate-400/15 bg-[#0A111D]/92 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="sos-message"
                  className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#94A3B8]"
                >
                  Emergency Message
                </label>

                {speechSupported && (
                  <div className="flex items-center gap-1.5">
                    <div
                      className="inline-flex rounded border border-slate-400/15 bg-[#050A12] p-0.5"
                      role="group"
                      aria-label="Voice language"
                    >
                      {(["bn-BD", "en-US"] as const).map((locale) => (
                        <button
                          key={locale}
                          type="button"
                          onClick={() => {
                            if (isListening) stopListening();
                            setSpeechLocale(locale);
                            setSpeechError(null);
                          }}
                          className={`min-h-[32px] rounded px-2 font-mono text-[10px] font-medium transition-colors ${
                            speechLocale === locale
                              ? "bg-[#22D3EE]/20 text-[#22D3EE]"
                              : "text-[#64748B] hover:text-[#94A3B8]"
                          }`}
                        >
                          {locale}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleToggleMic}
                      aria-pressed={isListening}
                      aria-label={
                        isListening ? "Stop voice input" : "Start voice input"
                      }
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border px-2.5 text-xs font-medium transition-colors ${
                        isListening
                          ? "border-[#EF4444]/60 bg-[#EF4444]/20 text-[#EF4444]"
                          : "border-slate-400/20 bg-[#101A2B] text-[#F1F5F9] hover:border-[#22D3EE]/40 hover:text-[#22D3EE]"
                      }`}
                    >
                      {isListening ? (
                        <MicOff className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <Mic className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </button>
                  </div>
                )}
              </div>

              <textarea
                id="sos-message"
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  if (submitError) setSubmitError(null);
                }}
                rows={4}
                placeholder="Write in Bangla, Banglish, or English... (e.g. ছাদে আটকে আছি, নৌকা দরকার)"
                className="font-bangla w-full resize-y rounded-md border border-slate-400/15 bg-[#050A12] px-3 py-2.5 text-sm leading-relaxed text-[#F1F5F9] placeholder:text-[#64748B] focus:border-[#22D3EE]/60 focus:outline-none"
              />

              {isListening && (
                <p className="flex items-center gap-1.5 text-[11px] text-[#22D3EE]">
                  <span className="h-2 w-2 rounded-full bg-[#EF4444] animate-pulse" />
                  <span>Listening ({speechLocale})... speak clearly.</span>
                </p>
              )}

              {speechError && (
                <p className="flex items-center gap-1.5 text-[11px] text-[#F59E0B]">
                  <AlertTriangle
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span>{speechError}</span>
                </p>
              )}
            </section>

            {/* Headcount Stepper & Optional Contact */}
            <section className="rounded-lg border border-slate-400/15 bg-[#0A111D]/92 p-3 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#94A3B8]">
                    People Stranded
                  </p>
                  <p className="text-xs text-[#64748B]">Range 1–100</p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleStepHeadcount(-1)}
                    disabled={headcount <= 1}
                    aria-label="Decrease headcount"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-slate-400/20 bg-[#101A2B] text-[#F1F5F9] transition-colors hover:border-slate-400/35 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                  <div className="flex min-h-[44px] w-14 items-center justify-center rounded border border-slate-400/15 bg-[#050A12] font-mono text-base font-semibold tabular-nums text-[#F1F5F9]">
                    {headcount}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStepHeadcount(1)}
                    disabled={headcount >= 100}
                    aria-label="Increase headcount"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-slate-400/20 bg-[#101A2B] text-[#F1F5F9] transition-colors hover:border-slate-400/35 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-slate-400/10 pt-3">
                <div className="space-y-1">
                  <label
                    htmlFor="sos-name"
                    className="block text-[10px] font-medium uppercase tracking-[0.12em] text-[#64748B]"
                  >
                    Name (Optional)
                  </label>
                  <input
                    id="sos-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    maxLength={80}
                    className="min-h-[44px] w-full rounded border border-slate-400/15 bg-[#050A12] px-2.5 text-xs text-[#F1F5F9] placeholder:text-[#64748B] focus:border-[#22D3EE]/60 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="sos-phone"
                    className="block text-[10px] font-medium uppercase tracking-[0.12em] text-[#64748B]"
                  >
                    Phone (Optional)
                  </label>
                  <input
                    id="sos-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="017XX-XXXXXX"
                    maxLength={32}
                    className="min-h-[44px] w-full rounded border border-slate-400/15 bg-[#050A12] px-2.5 font-mono text-xs tabular-nums text-[#F1F5F9] placeholder:text-[#64748B] focus:border-[#22D3EE]/60 focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Location Picker */}
            <section className="rounded-lg border border-slate-400/15 bg-[#0A111D]/92 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#94A3B8]">
                  Location Coordinates
                </p>
                <span className="font-mono text-[10px] text-[#64748B]">
                  WGS84
                </span>
              </div>

              <button
                type="button"
                onClick={handleUseGps}
                disabled={gpsLoading}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded border border-[#22D3EE]/40 bg-[#22D3EE]/12 px-3 text-xs font-semibold text-[#22D3EE] transition-colors hover:bg-[#22D3EE]/20 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {gpsLoading ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    strokeWidth={1.75}
                  />
                ) : (
                  <LocateFixed className="h-4 w-4" strokeWidth={1.75} />
                )}
                <span>{gpsLoading ? "Acquiring GPS..." : "Use My GPS"}</span>
              </button>

              {gpsStatus && !gpsError && (
                <p className="text-[11px] text-[#10B981]">{gpsStatus}</p>
              )}

              {gpsError && (
                <p className="flex items-start gap-1.5 text-[11px] text-[#F59E0B]">
                  <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span>{gpsError}</span>
                </p>
              )}

              <div className="space-y-1.5">
                <p className="text-[10px] uppercase tracking-[0.12em] text-[#64748B]">
                  Corridor Presets
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {CORRIDOR_PRESETS.map((preset) => {
                    const active = selectedPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handlePresetSelect(preset)}
                        className={`flex min-h-[48px] flex-col items-center justify-center rounded border px-1.5 py-1.5 text-center transition-colors ${
                          active
                            ? "border-[#22D3EE]/55 bg-[#101A2B] text-[#22D3EE]"
                            : "border-slate-400/15 bg-[#050A12] text-[#94A3B8] hover:border-slate-400/30 hover:text-[#F1F5F9]"
                        }`}
                      >
                        <span className="text-[11px] font-medium leading-tight">
                          {preset.label}
                        </span>
                        <span className="mt-0.5 text-[9px] text-[#64748B]">
                          {preset.subLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Crisp Monospace Readout */}
              <div className="flex items-center justify-between gap-2 rounded border border-slate-400/15 bg-[#050A12] px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-medium text-[#F1F5F9]">
                    {areaLabel}
                  </p>
                  <p className="font-mono text-[11px] tabular-nums text-[#22D3EE]">
                    {formatCoord(coords[1], "N", "S")},{" "}
                    {formatCoord(coords[0], "E", "W")}
                  </p>
                </div>
                <MapPin
                  className="h-4 w-4 shrink-0 text-[#22D3EE]"
                  strokeWidth={1.75}
                />
              </div>
            </section>

            {/* Form Validation / Server Error */}
            {submitError && (
              <div className="flex items-start gap-2 rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2.5 text-xs text-[#EF4444]">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                />
                <span>{submitError}</span>
              </div>
            )}

            {/* Primary Signal Red SOS CTA */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-md border border-[#EF4444]/70 bg-[#EF4444] px-5 text-sm font-bold uppercase tracking-[0.1em] text-white shadow-[0_0_24px_rgba(239,68,68,0.42)] transition-all hover:bg-[#DC2626] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
            >
              {isSubmitting ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    strokeWidth={2}
                  />
                  <span>Sending SOS...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" strokeWidth={2} />
                  <span>{isOnline ? "SEND SOS" : "QUEUE SOS OFFLINE"}</span>
                </>
              )}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
