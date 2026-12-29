"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudOff,
  Contrast,
  Crosshair,
  Copy,
  Loader2,
  MapPin,
  MessageSquare,
  Ship,
  Truck,
  Mic,
  MicOff,
  Minus,
  Plus,
  RefreshCw,
  Send,
  Cpu,
  SlidersHorizontal,
  Waves,
} from "lucide-react";
import type { AiSource, PriorityLevel, SosAlert } from "@/lib/types";

const OFFLINE_QUEUE_KEY = "aquagrid_offline_sos";
const ACTIVE_SOS_KEY = "aquagrid_active_sos_id";
// Set the real local SIM gateway number via NEXT_PUBLIC_SOS_SMS_NUMBER.
const SOS_SMS_NUMBER = process.env.NEXT_PUBLIC_SOS_SMS_NUMBER || "+8801700000000";

interface ActiveDispatchInfo {
  id: string;
  mode: "ROAD" | "BOAT";
  status: string;
  depotName: string;
  shelterName: string;
  distanceKm: number;
  etaMinutes: number;
  rerouted: boolean;
  routeReason?: string;
  shelterRerouted: boolean;
  skippedShelterName?: string;
  allSheltersFull: boolean;
  fleetExhausted: boolean;
  updatedAt: string;
}

function newClientRequestId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
const THEME_KEY = "aquagrid_theme";

const EMERGENCY_CHIPS = [
  "ছাদে আটকে আছি",
  "রোগী / অসুস্থ",
  "গর্ভবতী মা / বাচ্চা",
  "খাবার ও পানি নেই",
  "নৌকা দরকার",
  "Bus / vehicle stranded",
] as const;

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
  clientRequestId: string;
}

interface GpsFix {
  lng: number;
  lat: number;
  accuracy: number | null;
  capturedAt: Date;
  source: "live" | "cached-gps";
}

interface CachedGps {
  lat: number;
  lng: number;
  accuracy: number | null;
  capturedAt: number;
}

const LAST_GPS_KEY = "aquagrid_last_gps";

function readLastGps(): CachedGps | null {
  try {
    const raw = window.localStorage.getItem(LAST_GPS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedGps>;
    const lat = Number(parsed.lat);
    const lng = Number(parsed.lng);
    const capturedAt = Number(parsed.capturedAt);
    if (
      !Number.isFinite(lat) || lat < -90 || lat > 90 ||
      !Number.isFinite(lng) || lng < -180 || lng > 180 ||
      !Number.isFinite(capturedAt) || capturedAt <= 0
    ) return null;
    return {
      lat,
      lng,
      accuracy: typeof parsed.accuracy === "number" ? parsed.accuracy : null,
      capturedAt,
    };
  } catch {
    return null;
  }
}

function formatGpsAge(capturedAt: number): string {
  const mins = Math.floor((Date.now() - capturedAt) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  return new Date(capturedAt).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

type SpeechLocale = "bn-BD" | "en-US";
type Theme = "dark" | "light";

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

function priorityMeta(priority: PriorityLevel): {
  label: string;
  color: string;
} {
  if (priority === "CRITICAL") return { label: "Critical", color: "#EF5350" };
  if (priority === "HIGH") return { label: "High", color: "#F59E0B" };
  return { label: "Monitor", color: "#3DD68C" };
}

function aiSourceLabel(aiSource: AiSource): string {
  return aiSource === "gemini" ? "Gemini" : "Rule";
}

function formatCoord(value: number, pos: string, neg: string): string {
  const dir = value >= 0 ? pos : neg;
  return `${Math.abs(value).toFixed(5)}° ${dir}`;
}

function joinSpoken(base: string, spoken: string): string {
  const clean = spoken.trim();
  if (!clean) return base;
  if (!base) return clean;
  return `${base}${/\s$/.test(base) ? "" : " "}${clean}`;
}

export default function CitizenSosPage() {
  // Theme (shared with the dashboard via aquagrid_theme)
  const [theme, setTheme] = useState<Theme>("dark");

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

  // Location state: GPS only, nothing pre-populated
  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsHint, setGpsHint] = useState<string | null>(null);
  const [lastGps, setLastGps] = useState<CachedGps | null>(null);

  // Voice-to-text state
  const [speechSupported, setSpeechSupported] = useState<boolean>(false);
  const [speechLocale, setSpeechLocale] = useState<SpeechLocale>("bn-BD");
  const [isListening, setIsListening] = useState<boolean>(false);
  const [interimTranscript, setInterimTranscript] = useState<string>("");
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const baseMessageRef = useRef<string>("");
  const finalTranscriptRef = useRef<string>("");
  const processedFinalRef = useRef<Set<number>>(new Set());

  // Submission & receipt state
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SosAlert | null>(null);
  const [activeDispatch, setActiveDispatch] = useState<ActiveDispatchInfo | null>(null);
  const [trackingUpdatedAt, setTrackingUpdatedAt] = useState<number | null>(null);
  const [trackingReconnecting, setTrackingReconnecting] = useState(false);
  const [trackingClosed, setTrackingClosed] = useState(false);
  const [confirmAnother, setConfirmAnother] = useState(false);
  const [smsCopied, setSmsCopied] = useState(false);
  const [, setNowTick] = useState(0);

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
            clientRequestId: payload.clientRequestId,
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
    let lastSynced: SosAlert | null = null;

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
        clientRequestId: item.clientRequestId ?? item.id,
      });

      if (result.kind === "ok") {
        syncedCount += 1;
        lastSynced = result.alert;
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

    if (syncedCount > 0 && lastSynced) {
      setSyncNotice("Back online — queued SOS sent!");
      try {
        window.localStorage.setItem(ACTIVE_SOS_KEY, lastSynced._id);
      } catch { /* ignore */ }
      setTrackingClosed(false);
      setReceipt(lastSynced);
    }
  }, [postSosPayload]);

  // Initial client-side hydration: theme, online status, queue, speech check
  useEffect(() => {
    setTheme(
      document.documentElement.dataset.theme === "light" ? "light" : "dark"
    );
    setIsOnline(navigator.onLine);
    setQueue(readOfflineQueue());
    setLastGps(readLastGps());
    setSpeechSupported(getSpeechConstructor() !== null);
    if (navigator.onLine) void flushOfflineQueue();
    try {
      const activeId = window.localStorage.getItem(ACTIVE_SOS_KEY);
      if (activeId) {
        void fetch(`/api/sos/${encodeURIComponent(activeId)}`, { cache: "no-store" })
          .then(async (res) => {
            if (!res.ok) return;
            const data = (await res.json()) as {
              alert: SosAlert;
              activeDispatch: ActiveDispatchInfo | null;
            };
            setReceipt(data.alert);
            setActiveDispatch(data.activeDispatch);
            setTrackingUpdatedAt(Date.now());
          })
          .catch(() => { /* keep form; tracking retries when submitted */ });
      }
    } catch { /* ignore */ }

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

  // Live two-way tracking: poll HQ state every 3s while waiting/dispatched.
  useEffect(() => {
    if (!receipt || receipt.status === "RESCUED" || trackingClosed) return;
    let cancelled = false;
    const poll = async () => {
      if (document.hidden || !navigator.onLine) return;
      try {
        const res = await fetch(`/api/sos/${encodeURIComponent(receipt._id)}`, {
          cache: "no-store",
        });
        if (cancelled) return;
        if (res.status === 404) {
          setTrackingClosed(true);
          return;
        }
        if (!res.ok) throw new Error("poll failed");
        const data = (await res.json()) as {
          alert: SosAlert;
          activeDispatch: ActiveDispatchInfo | null;
        };
        if (cancelled) return;
        setReceipt(data.alert);
        setActiveDispatch(data.activeDispatch);
        setTrackingUpdatedAt(Date.now());
        setTrackingReconnecting(false);
      } catch {
        if (!cancelled) setTrackingReconnecting(true);
      }
    };
    const interval = window.setInterval(() => void poll(), 3000);
    const tick = window.setInterval(() => setNowTick((n) => n + 1), 1000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.clearInterval(tick);
    };
  }, [receipt?._id, receipt?.status, trackingClosed]);

  const handleToggleTheme = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // Theme still applies for this session
    }
  };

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

  const handleUseGps = () => {
    setGpsError(null);
    setGpsHint(null);

    if (typeof window === "undefined") return;

    if (!window.isSecureContext) {
      setGpsError(
        "GPS needs a secure (HTTPS) page. Open this page over HTTPS, then tap Retry GPS."
      );
      return;
    }

    if (!("geolocation" in navigator) || !navigator.geolocation) {
      setGpsError(
        "This browser does not support GPS location. Try a recent Chrome, Edge, or Safari."
      );
      return;
    }

    const onSuccess = (position: GeolocationPosition) => {
      const fix: GpsFix = {
        lng: Number(position.coords.longitude.toFixed(5)),
        lat: Number(position.coords.latitude.toFixed(5)),
        accuracy:
          typeof position.coords.accuracy === "number"
            ? position.coords.accuracy
            : null,
        capturedAt: new Date(position.timestamp || Date.now()),
        source: "live",
      };
      setGpsFix(fix);
      setGpsError(null);
      setGpsHint(null);
      setGpsLoading(false);
      const cached: CachedGps = {
        lat: fix.lat,
        lng: fix.lng,
        accuracy: fix.accuracy,
        capturedAt: fix.capturedAt.getTime(),
      };
      setLastGps(cached);
      try {
        window.localStorage.setItem(LAST_GPS_KEY, JSON.stringify(cached));
      } catch {
        // Storage unavailable; live fix still applies.
      }
    };

    const onFinalError = (err: GeolocationPositionError) => {
      setGpsLoading(false);
      setGpsHint(null);
      if (err.code === err.PERMISSION_DENIED) {
        setGpsError(
          "Location permission was denied. Allow Location for this site in your browser settings, then tap Retry GPS."
        );
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        setGpsError(
          "GPS signal was not found. Move near a window or outdoors, then tap Retry GPS."
        );
      } else if (err.code === err.TIMEOUT) {
        setGpsError(
          "GPS took too long to respond. Step near a window or outdoors, check that device location is on, then tap Retry GPS."
        );
      } else {
        setGpsError("GPS failed. Tap Retry GPS to try again.");
      }
    };

    setGpsLoading(true);
    // Stage 1: fast fresh lock. Stage 2 (timeout only): longer window
    // allowing a recent OS-cached fix, for weak-signal/offline phones.
    navigator.geolocation.getCurrentPosition(
      onSuccess,
      (err) => {
        if (err.code === err.TIMEOUT) {
          setGpsHint(
            "Signal is weak — retrying GPS (go near a window or outdoors for a fresh lock)."
          );
          navigator.geolocation.getCurrentPosition(onSuccess, onFinalError, {
            enableHighAccuracy: true,
            timeout: 30000,
            maximumAge: 300000,
          });
          return;
        }
        onFinalError(err);
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  };

  const handleUseLastGps = () => {
    if (!lastGps) return;
    setGpsFix({
      lat: lastGps.lat,
      lng: lastGps.lng,
      accuracy: lastGps.accuracy,
      capturedAt: new Date(lastGps.capturedAt),
      source: "cached-gps",
    });
    setGpsError(null);
    setGpsHint(null);
  };

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setIsListening(false);
    setInterimTranscript("");
  }, []);

  const handleSelectLocale = (locale: SpeechLocale) => {
    if (locale === speechLocale) return;
    if (isListening) {
      stopListening();
      setSpeechNotice(
        locale === "en-US"
          ? "Switched to English — tap the mic to speak."
          : "বাংলায় বদলানো হয়েছে — বলতে মাইকে চাপ দিন।"
      );
    }
    setSpeechLocale(locale);
    setSpeechError(null);
  };

  const handleToggleMic = () => {
    setSpeechError(null);
    setSpeechNotice(null);

    if (isListening) {
      stopListening();
      return;
    }

    if (!navigator.onLine) {
      setSpeechError(
        "Voice input requires internet. Reconnect, or type your message."
      );
      return;
    }

    const SpeechCtor = getSpeechConstructor();
    if (!SpeechCtor) {
      setSpeechSupported(false);
      setSpeechError(
        "Voice input is not supported in this browser — use Chrome, or your keyboard's voice mic."
      );
      return;
    }

    // Never run two sessions at once
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = speechLocale;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      baseMessageRef.current = message;
      finalTranscriptRef.current = "";
      processedFinalRef.current = new Set();

      recognition.onstart = () => {
        setIsListening(true);
        setSpeechError(null);
      };

      recognition.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result?.[0]?.transcript ?? "";
          if (!transcript) continue;
          if (result.isFinal) {
            // Mobile Chrome can re-deliver cumulative finals; each result
            // index is committed exactly once so words never duplicate.
            if (processedFinalRef.current.has(i)) continue;
            processedFinalRef.current.add(i);
            finalTranscriptRef.current = joinSpoken(
              finalTranscriptRef.current,
              transcript
            );
          } else {
            interim = joinSpoken(interim, transcript);
          }
        }
        setInterimTranscript(interim);
        if (finalTranscriptRef.current) {
          setMessage(
            joinSpoken(baseMessageRef.current, finalTranscriptRef.current)
          );
          setSubmitError(null);
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        setInterimTranscript("");
        if (event.error === "aborted") {
          // User cancelled or switched language; stay silent
          return;
        }
        if (
          event.error === "not-allowed" ||
          event.error === "service-not-allowed"
        ) {
          setSpeechError(
            "Microphone permission was denied. Allow the microphone in your browser settings, then tap the mic again. Some privacy browsers (like Brave) block built-in voice input."
          );
        } else if (event.error === "network") {
          setSpeechError(
            "The browser's speech service could not be reached. This happens offline, on restricted networks, or in Brave — try Chrome or Edge, or use your phone keyboard's Bangla/English voice mic."
          );
        } else if (event.error === "audio-capture") {
          setSpeechError("No microphone detected on this device.");
        } else if (event.error === "no-speech") {
          setSpeechError(
            "Didn't catch anything — try speaking closer to the mic."
          );
        } else if (event.error === "language-not-supported") {
          setSpeechError(
            "This browser does not support voice input for the selected language."
          );
        } else {
          setSpeechError("Voice input stopped unexpectedly. Please type instead.");
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript("");
        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setInterimTranscript("");
      setSpeechError("Could not start the microphone. Please type your message.");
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

  const canSend = message.trim().length > 0 && gpsFix !== null && !isSubmitting;
  const sendHint = !message.trim()
    ? "Describe your emergency or tap a quick tag above."
    : !gpsFix
      ? "Capture your GPS location to enable Send SOS."
      : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSyncNotice(null);

    if (isListening) stopListening();

    const trimmedMsg = message.trim();
    if (!trimmedMsg) {
      setSubmitError("Describe your emergency or tap a quick tag above.");
      return;
    }
    if (!gpsFix) {
      setSubmitError("Capture your GPS location before sending.");
      return;
    }

    const payload: Omit<QueuedSosPayload, "id" | "queuedAt"> = {
      clientRequestId: newClientRequestId(),
      name: name.trim() || undefined,
      phone: phone.trim() || undefined,
      message: trimmedMsg,
      headcount,
      lng: gpsFix.lng,
      lat: gpsFix.lat,
      areaLabel: "Live GPS position",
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
      try {
        window.localStorage.setItem(ACTIVE_SOS_KEY, result.alert._id);
      } catch { /* ignore */ }
      setTrackingClosed(false);
      setActiveDispatch(null);
      setTrackingUpdatedAt(Date.now());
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
    try {
      window.localStorage.removeItem(ACTIVE_SOS_KEY);
    } catch { /* ignore */ }
    setReceipt(null);
    setActiveDispatch(null);
    setTrackingClosed(false);
    setConfirmAnother(false);
    setMessage("");
    setHeadcount(1);
    setSubmitError(null);
    setSpeechError(null);
    setSpeechNotice(null);
  };

  const receiptPriority = receipt ? priorityMeta(receipt.priority) : null;
  const ringCircumference = 2 * Math.PI * 30;
  const ringFraction = receipt
    ? Math.min(1, Math.max(0, receipt.urgencyScore / 100))
    : 0;

  const smsUsingCached = !gpsFix && !receipt && lastGps !== null;
  const smsCoords = gpsFix
    ? `${gpsFix.lat.toFixed(5)},${gpsFix.lng.toFixed(5)}`
    : receipt
      ? `${receipt.location.coordinates[1].toFixed(5)},${receipt.location.coordinates[0].toFixed(5)}`
      : lastGps
        ? `${lastGps.lat.toFixed(5)},${lastGps.lng.toFixed(5)}`
        : "NO-GPS";
  const smsMessage = (message.trim() || receipt?.message || "Need rescue").replace(/\s+/g, " ");
  const smsText = `SOS ${smsCoords} ${receipt?.headcount ?? headcount}P ${smsMessage}`.slice(0, 150);
  const smsHref = `sms:${SOS_SMS_NUMBER}?body=${encodeURIComponent(smsText)}`;
  const handleCopySms = async () => {
    try {
      await navigator.clipboard.writeText(smsText);
      setSmsCopied(true);
      window.setTimeout(() => setSmsCopied(false), 2000);
    } catch { /* clipboard unavailable */ }
  };
  const smsBlock = (
    <div className="space-y-2">
      {smsUsingCached && lastGps && (
        <p className="text-[12px] tabular-nums text-[#F59E0B]">
          Using last known GPS from {formatGpsAge(lastGps.capturedAt)}
        </p>
      )}
      <div className="flex gap-2">
        <a
          href={smsHref}
          className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--bg-elevated)] px-4 text-[13.5px] font-medium text-[var(--text-primary)] transition-opacity hover:opacity-90"
        >
          <MessageSquare className="h-4 w-4" strokeWidth={1.75} />
          <span>Send via SMS</span>
        </a>
        <button
          type="button"
          onClick={() => void handleCopySms()}
          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[var(--bg-elevated)] px-3.5 text-[13px] text-[var(--text-secondary)] transition-opacity hover:opacity-90"
        >
          {smsCopied ? <Check className="h-4 w-4" strokeWidth={1.75} /> : <Copy className="h-4 w-4" strokeWidth={1.75} />}
          <span>{smsCopied ? "Copied" : "Copy SMS"}</span>
        </button>
      </div>
      <details className="rounded-xl bg-[var(--bg-elevated)]/60 px-3.5 py-2.5">
        <summary className="cursor-pointer text-[12px] text-[var(--text-secondary)]">
          SMS preview{smsCoords === "NO-GPS" ? " — capture GPS first for coordinates" : ""}
        </summary>
        <p className="mt-1.5 break-all font-mono text-[11.5px] tabular-nums text-[var(--text-secondary)]">
          {smsText}
        </p>
      </details>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 bg-[var(--bg-canvas)]/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 w-full max-w-md items-center justify-between gap-2 px-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-primary)]">
              <Waves className="h-4.5 w-4.5" strokeWidth={1.75} />
            </span>
            <span className="text-[15px] font-medium tracking-tight">
              AquaGrid
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: isOnline ? "#3DD68C" : "#F59E0B" }}
              />
              {isOnline ? "Online" : "Offline"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={
                theme === "dark"
                  ? "Switch to light theme"
                  : "Switch to dark theme"
              }
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              <Contrast className="h-4.5 w-4.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md space-y-3 px-4 pb-10 pt-2">
        {queue.length > 0 && (
          <div className="rounded-2xl bg-[#F59E0B]/12 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CloudOff
                  className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#F59E0B]"
                  strokeWidth={1.75}
                />
                <div>
                  <p className="text-[13px] font-medium tabular-nums text-[#F59E0B]">
                    Saved offline ({queue.length} queued) — will auto-send when signal returns
                  </p>
                  <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                    Stored on this device. Will auto-send when online.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void flushOfflineQueue()}
                disabled={isFlushing || !isOnline}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#F59E0B]/15 px-3.5 text-[13px] font-medium text-[#F59E0B] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-4 w-4 ${isFlushing ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                />
                <span>{isFlushing ? "Syncing" : "Retry now"}</span>
              </button>
            </div>
            <div className="mt-3">{smsBlock}</div>
          </div>
        )}

        {syncNotice && (
          <div className="flex items-center gap-2 rounded-2xl bg-[#3DD68C]/12 px-4 py-3 text-[13px] text-[#3DD68C]">
            <CheckCircle2 className="h-4.5 w-4.5 shrink-0" strokeWidth={1.75} />
            <span>{syncNotice}</span>
          </div>
        )}

        {trackingClosed ? (
          <section className="rounded-2xl bg-[var(--bg-surface)] p-5 text-center">
            <p className="text-[15px] font-medium">This SOS request was closed or removed by command</p>
            <button
              type="button"
              onClick={handleResetReceipt}
              className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 text-[14px] font-medium text-[var(--accent-solid-ink)]"
            >
              <Send className="h-4 w-4" strokeWidth={1.75} />
              <span>Send another SOS</span>
            </button>
          </section>
        ) : receipt && receiptPriority ? (
          <section className="rounded-2xl bg-[var(--bg-surface)] p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-1.5 text-[#3DD68C]">
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                  <span className="text-[12px] font-medium">
                    SOS received by command
                  </span>
                </div>
                <h1 className="mt-2 text-[20px] font-normal leading-tight tracking-tight">
                  Rescue triage{" "}
                  <span className="font-light text-[var(--text-secondary)]">
                    confirmed
                  </span>
                </h1>
                <p className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] text-[var(--text-secondary)]">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: receiptPriority.color }}
                  />
                  {receiptPriority.label}
                </p>
              </div>

              <div className="relative h-[72px] w-[72px] shrink-0">
                <svg viewBox="0 0 72 72" className="h-full w-full -rotate-90">
                  <circle
                    cx="36"
                    cy="36"
                    r="30"
                    fill="none"
                    stroke="var(--bg-elevated)"
                    strokeWidth="5"
                  />
                  <circle
                    cx="36"
                    cy="36"
                    r="30"
                    fill="none"
                    stroke={receiptPriority.color}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={`${ringFraction * ringCircumference} ${ringCircumference}`}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-[18px] font-light leading-none tabular-nums">
                    {receipt.urgencyScore}
                  </span>
                  <span className="mt-0.5 text-[9px] text-[var(--text-muted)]">
                    urgency
                  </span>
                </div>
              </div>
            </div>


            {/* Live tracking hero */}
            <div className="mt-5 space-y-3">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] tabular-nums text-[var(--text-secondary)]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${receipt.status === "RESCUED" ? "bg-[#3DD68C]" : trackingReconnecting ? "bg-[#F59E0B]" : "animate-pulse bg-[#38BDF8]"}`}
                />
                {receipt.status === "RESCUED"
                  ? "• Completed"
                  : trackingReconnecting
                    ? "• Reconnecting"
                    : "• Live tracking"}
                {trackingUpdatedAt
                  ? ` · Updated ${Math.max(0, Math.round((Date.now() - trackingUpdatedAt) / 1000))}s ago`
                  : ""}
              </p>

              {receipt.status === "RESCUED" ? (
                <div className="rounded-2xl bg-[#3DD68C]/12 p-4">
                  <p className="flex items-center gap-2 text-[16px] font-medium text-[#3DD68C]">
                    <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} />
                    Marked Rescued
                  </p>
                  <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                    Rescue completed{activeDispatch ? ` · Destination: ${activeDispatch.shelterName}` : ""}
                  </p>
                </div>
              ) : activeDispatch ? (
                <div className={`rounded-2xl p-4 ${activeDispatch.mode === "BOAT" ? "bg-[#38BDF8]/12" : "bg-[#F59E0B]/12"}`}>
                  <p className={`flex items-center gap-2 text-[16px] font-medium ${activeDispatch.mode === "BOAT" ? "text-[#38BDF8]" : "text-[#F59E0B]"}`}>
                    {activeDispatch.mode === "BOAT" ? (
                      <Ship className="h-5 w-5" strokeWidth={1.75} />
                    ) : (
                      <Truck className="h-5 w-5" strokeWidth={1.75} />
                    )}
                    <span className="tabular-nums">
                      {activeDispatch.mode === "BOAT" ? "Boat" : "Road Unit"} Dispatched · ETA {activeDispatch.etaMinutes} min
                    </span>
                  </p>
                  <p className="mt-1.5 text-[13px] tabular-nums text-[var(--text-secondary)]">
                    {activeDispatch.depotName} → You → {activeDispatch.shelterName} · {activeDispatch.distanceKm} km
                  </p>
                  {(activeDispatch.shelterRerouted || activeDispatch.routeReason) && (
                    <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                      {activeDispatch.shelterRerouted
                        ? "Routed to open shelter with available beds"
                        : activeDispatch.routeReason}
                    </p>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl bg-[#F59E0B]/10 p-4">
                  <p className="flex items-center gap-2 text-[15px] font-medium">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: receiptPriority.color }} />
                    Alert received
                  </p>
                  <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                    Triage complete — awaiting nearest rescue unit
                  </p>
                  <div className="mt-3">{smsBlock}</div>
                </div>
              )}

              <div className="flex items-center gap-2 px-1" aria-label="Rescue progress">
                {["Received", "Dispatched", "Rescued"].map((step, i) => {
                  const done =
                    i === 0 ||
                    (i === 1 && (activeDispatch !== null || receipt.status !== "OPEN")) ||
                    (i === 2 && receipt.status === "RESCUED");
                  return (
                    <div key={step} className="flex flex-1 items-center gap-2 last:flex-none">
                      <span className="flex items-center gap-1.5">
                        <span className={`h-2 w-2 rounded-full ${done ? "bg-[#3DD68C]" : "bg-[var(--bg-elevated)]"}`} />
                        <span className={`text-[11.5px] ${done ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"}`}>{step}</span>
                      </span>
                      {i < 2 && <span className={`h-px flex-1 ${done ? "bg-[#3DD68C]/50" : "bg-[var(--hairline)]"}`} />}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-5 space-y-1.5">
              <p className="text-[12px] text-[var(--text-secondary)]">
                Summary
              </p>
              <p className="font-bangla text-[15px] leading-relaxed">
                {receipt.summary}
              </p>
              <p className="font-bangla text-[13.5px] leading-relaxed text-[var(--text-secondary)]">{receipt.message}</p>
              <p className="inline-flex items-center gap-1 text-[11.5px] text-[var(--text-muted)]">
                {receipt.aiSource === "gemini" ? (
                  <Cpu className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                Triage source: {aiSourceLabel(receipt.aiSource)}
              </p>
            </div>

            {receipt.needs.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {receipt.needs.map((need) => (
                  <span
                    key={need}
                    className="rounded-full bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)]"
                  >
                    {need}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-5 rounded-2xl bg-[var(--bg-elevated)]/70 p-4">
              <div className="flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
                <MapPin className="h-4 w-4" strokeWidth={1.75} />
                <span>Submitted location</span>
              </div>
              <p className="mt-1.5 text-[13.5px] font-medium">
                {receipt.areaLabel}
              </p>
              <p className="mt-0.5 font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
                {formatCoord(receipt.location.coordinates[1], "N", "S")},{" "}
                {formatCoord(receipt.location.coordinates[0], "E", "W")}
              </p>
              <p className="mt-1.5 text-[12px] tabular-nums text-[var(--text-muted)]">
                People: {receipt.headcount} · Ref:{" "}
                <span className="font-mono">{receipt._id.slice(0, 12)}</span>
              </p>
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              {confirmAnother && receipt.status !== "RESCUED" ? (
                <div className="rounded-xl bg-[#F59E0B]/10 p-3.5 text-center">
                  <p className="text-[13px] text-[#F59E0B]">Your current SOS is still active. Stop tracking it?</p>
                  <div className="mt-2.5 flex gap-2">
                    <button type="button" onClick={handleResetReceipt} className="min-h-[44px] flex-1 rounded-xl bg-[#F59E0B]/15 text-[13px] font-medium text-[#F59E0B]">Yes, send another</button>
                    <button type="button" onClick={() => setConfirmAnother(false)} className="min-h-[44px] flex-1 rounded-xl bg-[var(--bg-elevated)] text-[13px]">Keep tracking</button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => (receipt.status === "RESCUED" ? handleResetReceipt() : setConfirmAnother(true))}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] px-4 text-[14px] font-medium text-[var(--accent-solid-ink)] transition-opacity hover:opacity-90"
                >
                  <Send className="h-4 w-4" strokeWidth={1.75} />
                  <span>Send another SOS</span>
                </button>
              )}
            </div>
          </section>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="space-y-3"
          >
            <div className="px-1 pb-1 pt-2">
              <h1 className="text-[26px] font-normal leading-tight tracking-tight">
                Emergency{" "}
                <span className="font-light text-[var(--text-secondary)]">
                  Citizen SOS
                </span>
              </h1>
              <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                Sylhet · Chhatak · Sunamganj corridor
              </p>
            </div>

            <section className="rounded-2xl bg-[var(--bg-surface)] p-4">
              <p className="mb-3 text-[13px] font-medium">
                Quick emergency tags
              </p>
              <div className="grid grid-cols-2 gap-2">
                {EMERGENCY_CHIPS.map((chip) => {
                  const isAdded = message.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleChipToggle(chip)}
                      aria-pressed={isAdded}
                      className={`font-bangla flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-center text-[14px] font-medium leading-tight transition-opacity hover:opacity-90 ${
                        isAdded
                          ? "bg-[var(--accent-solid)] text-[var(--accent-solid-ink)]"
                          : "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                      }`}
                    >
                      {isAdded && (
                        <Check
                          className="h-3.5 w-3.5 shrink-0"
                          strokeWidth={2}
                        />
                      )}
                      <span>{chip}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3 rounded-2xl bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="sos-message"
                  className="text-[13px] font-medium"
                >
                  Emergency message
                </label>

                <div className="flex items-center gap-2">
                  <div
                    className="inline-flex rounded-xl bg-[var(--bg-elevated)] p-1"
                    role="group"
                    aria-label="Voice language"
                  >
                    {(
                      [
                        { locale: "bn-BD", label: "বাংলা" },
                        { locale: "en-US", label: "EN" },
                      ] as const
                    ).map(({ locale, label }) => (
                      <button
                        key={locale}
                        type="button"
                        onClick={() => handleSelectLocale(locale)}
                        aria-pressed={speechLocale === locale}
                        className={`font-bangla min-h-[36px] rounded-lg px-3 text-[12.5px] font-medium transition-colors ${
                          speechLocale === locale
                            ? "bg-[var(--accent-solid)] text-[var(--accent-solid-ink)]"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleMic}
                    disabled={!speechSupported || !isOnline}
                    aria-pressed={isListening}
                    aria-label={
                      isListening ? "Stop voice input" : "Start voice input"
                    }
                    className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                      isListening
                        ? "bg-[#EF5350]/15 text-[#EF5350] ring-1 ring-[#EF5350]/50"
                        : "bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:opacity-90"
                    }`}
                  >
                    {isListening ? (
                      <MicOff className="h-4.5 w-4.5" strokeWidth={1.75} />
                    ) : (
                      <Mic className="h-4.5 w-4.5" strokeWidth={1.75} />
                    )}
                  </button>
                </div>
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
                className="font-bangla w-full resize-y rounded-xl bg-[var(--bg-elevated)] px-3.5 py-3 text-[15px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-solid)]/30"
              />

              {isListening && (
                <p className="flex items-center gap-2 text-[12.5px] text-[var(--text-secondary)]">
                  <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#EF5350]" />
                  <span className="font-bangla min-w-0 truncate">
                    {interimTranscript
                      ? `Hearing: ${interimTranscript}`
                      : speechLocale === "bn-BD"
                        ? "শুনছি… বলুন"
                        : "Listening… speak now"}
                  </span>
                </p>
              )}

              {!speechSupported && (
                <p className="text-[12px] text-[var(--text-muted)]">
                  Voice input is not supported in this browser — use Chrome,
                  or your keyboard&apos;s voice mic.
                </p>
              )}
              {speechSupported && !isOnline && !isListening && (
                <p className="text-[12px] text-[var(--text-muted)]">
                  Voice input requires internet.
                </p>
              )}
              {speechNotice && (
                <p className="font-bangla text-[12.5px] text-[var(--text-secondary)]">
                  {speechNotice}
                </p>
              )}
              {speechError && (
                <p className="flex items-start gap-1.5 text-[12.5px] leading-snug text-[#F59E0B]">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span>{speechError}</span>
                </p>
              )}
            </section>

            <section className="space-y-4 rounded-2xl bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[13px] font-medium">People stranded</p>
                  <p className="mt-0.5 text-[12px] tabular-nums text-[var(--text-muted)]">
                    Range 1–100
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleStepHeadcount(-1)}
                    disabled={headcount <= 1}
                    aria-label="Decrease headcount"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-primary)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Minus className="h-4.5 w-4.5" strokeWidth={1.75} />
                  </button>
                  <div className="flex min-h-[44px] w-14 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[16px] font-medium tabular-nums">
                    {headcount}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStepHeadcount(1)}
                    disabled={headcount >= 100}
                    aria-label="Increase headcount"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-primary)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-4.5 w-4.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="sos-name"
                    className="block text-[12px] text-[var(--text-secondary)]"
                  >
                    Name (optional)
                  </label>
                  <input
                    id="sos-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    maxLength={80}
                    className="min-h-[44px] w-full rounded-xl bg-[var(--bg-elevated)] px-3.5 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-solid)]/30"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="sos-phone"
                    className="block text-[12px] text-[var(--text-secondary)]"
                  >
                    Phone (optional)
                  </label>
                  <input
                    id="sos-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="017XX-XXXXXX"
                    maxLength={32}
                    className="min-h-[44px] w-full rounded-xl bg-[var(--bg-elevated)] px-3.5 font-mono text-[13px] tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-solid)]/30"
                  />
                </div>
              </div>
            </section>

            <section className="space-y-3 rounded-2xl bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-medium">Location</p>
                {gpsFix && gpsFix.source === "live" && (
                  <span className="inline-flex items-center gap-1.5 text-[12px] tabular-nums text-[#3DD68C]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#3DD68C]" />
                    GPS locked{gpsFix.accuracy !== null ? ` · ±${Math.round(gpsFix.accuracy)}m` : ""}
                  </span>
                )}
                {gpsFix && gpsFix.source === "cached-gps" && (
                  <span className="inline-flex items-center gap-1.5 text-[12px] tabular-nums text-[#F59E0B]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
                    Last known GPS from {formatGpsAge(gpsFix.capturedAt.getTime())}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleUseGps}
                disabled={gpsLoading}
                className={`inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-4 text-[14.5px] font-medium transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 ${
                  gpsFix
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    : "bg-[var(--accent-solid)] text-[var(--accent-solid-ink)]"
                }`}
              >
                {gpsLoading ? (
                  <Loader2
                    className="h-4.5 w-4.5 animate-spin"
                    strokeWidth={1.75}
                  />
                ) : (
                  <Crosshair className="h-4.5 w-4.5" strokeWidth={1.75} />
                )}
                <span>
                  {gpsLoading
                    ? "Locating…"
                    : gpsFix
                      ? "Update GPS"
                      : gpsError
                        ? "Retry GPS"
                        : "Use My GPS"}
                </span>
              </button>

              {gpsFix ? (
                <div className="rounded-xl bg-[var(--bg-elevated)]/70 px-3.5 py-3">
                  <p className="text-[13px] font-medium tabular-nums">
                    {gpsFix.source === "live"
                      ? "Live GPS position"
                      : `Last known GPS from ${formatGpsAge(gpsFix.capturedAt.getTime())}`}
                  </p>
                  <p className="mt-0.5 font-mono text-[12.5px] tabular-nums text-[var(--text-secondary)]">
                    {formatCoord(gpsFix.lat, "N", "S")},{" "}
                    {formatCoord(gpsFix.lng, "E", "W")}
                  </p>
                  <p className="mt-1 text-[12px] tabular-nums text-[var(--text-muted)]">
                    {gpsFix.accuracy !== null
                      ? `±${Math.round(gpsFix.accuracy)}m accuracy · `
                      : ""}
                    Captured{" "}
                    {gpsFix.capturedAt.toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              ) : (
                <p className="flex items-start gap-2 text-[12.5px] leading-snug text-[var(--text-muted)]">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span>
                    No GPS coordinates yet. Tap Use My GPS to attach your live
                    location.
                  </span>
                </p>
              )}

              {gpsHint && (
                <p className="rounded-xl bg-[#38BDF8]/10 px-3.5 py-3 text-[12.5px] leading-snug text-[#38BDF8]">
                  {gpsHint}
                </p>
              )}

              {!gpsFix && lastGps && (
                <button
                  type="button"
                  onClick={handleUseLastGps}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#F59E0B]/12 px-4 text-[13.5px] font-medium tabular-nums text-[#F59E0B] transition-opacity hover:opacity-90"
                >
                  <MapPin className="h-4 w-4" strokeWidth={1.75} />
                  <span>Use last known GPS ({formatGpsAge(lastGps.capturedAt)})</span>
                </button>
              )}

              {gpsError && (
                <p className="flex items-start gap-1.5 rounded-xl bg-[#F59E0B]/12 px-3.5 py-3 text-[12.5px] leading-snug text-[#F59E0B]">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span>{gpsError}</span>
                </p>
              )}
            </section>

            {submitError && (
              <div className="flex items-start gap-2 rounded-2xl bg-[#EF5350]/12 px-4 py-3 text-[13px] leading-snug text-[#EF5350]">
                <AlertTriangle
                  className="mt-0.5 h-4.5 w-4.5 shrink-0"
                  strokeWidth={1.75}
                />
                <span>{submitError}</span>
              </div>
            )}

            <div className="space-y-2 pt-1">
              {sendHint && (
                <p className="text-center text-[12.5px] text-[var(--text-muted)]">
                  {sendHint}
                </p>
              )}
              <button
                type="submit"
                disabled={!canSend}
                className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#EF5350] px-5 text-[15px] font-medium text-white shadow-[0_8px_24px_rgba(239,83,80,0.28)] transition-colors hover:bg-[#E53935] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
              >
                {isSubmitting ? (
                  <>
                    <Loader2
                      className="h-4.5 w-4.5 animate-spin"
                      strokeWidth={2}
                    />
                    <span>Sending SOS…</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4.5 w-4.5" strokeWidth={2} />
                    <span>{isOnline ? "Send SOS" : "Queue SOS offline"}</span>
                  </>
                )}
              </button>
              {smsBlock}
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
