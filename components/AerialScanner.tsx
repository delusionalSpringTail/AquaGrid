"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  AlertCircle,
  ArrowLeft,
  Layers,
  Loader2,
  MapPinPlus,
  RotateCcw,
  ScanEye,
  ScanSearch,
  Sparkles,
  Upload,
  Users,
  Video,
  Waves,
  X,
} from "lucide-react";
import { ANCHORS } from "@/lib/corridor-data";
import type {
  FrameAnalysisResult,
  FrameDetection,
  PriorityLevel,
  SosAlert,
  StorageMode,
} from "@/lib/types";

interface AerialScannerProps {
  open: boolean;
  onClose: () => void;
  onPinned: (alert: SosAlert, storageMode?: StorageMode) => void;
}

interface AnchorPreset {
  id: string;
  label: string;
  areaLabel: string;
  coordinates: [number, number];
}

const ANCHOR_PRESETS: AnchorPreset[] = [
  {
    id: "sylhet-bank",
    label: "Sylhet Surma Bank",
    areaLabel: "Sylhet Surma Bank",
    coordinates: ANCHORS.keaneBridge,
  },
  {
    id: "chhatak-bazar",
    label: "Chhatak Bazar",
    areaLabel: "Chhatak Bazar, Sunamganj",
    coordinates: ANCHORS.chhatakBazar,
  },
  {
    id: "sunamganj-town",
    label: "Sunamganj Town",
    areaLabel: "Sunamganj Town",
    coordinates: ANCHORS.sunamganjTown,
  },
];

const MAX_RESIZE_WIDTH = 640;
const JPEG_QUALITY = 0.78;

function getBoxStyle(label: FrameDetection["label"]): {
  color: string;
  fill: string;
  tag: string;
} {
  switch (label) {
    case "person":
      return { color: "#EF5350", fill: "rgba(239, 83, 80, 0.12)", tag: "Person" };
    case "vehicle":
      return { color: "#EF5350", fill: "rgba(239, 83, 80, 0.12)", tag: "Vehicle" };
    case "boat":
      return { color: "#F59E0B", fill: "rgba(245, 158, 11, 0.12)", tag: "Boat" };
    case "rooftop_group":
      return { color: "#F59E0B", fill: "rgba(245, 158, 11, 0.12)", tag: "Rooftop" };
    case "flooded_road":
    default:
      return { color: "#38BDF8", fill: "rgba(56, 189, 248, 0.10)", tag: "Water" };
  }
}

function severityMeta(severity: PriorityLevel): {
  label: string;
  color: string;
} {
  switch (severity) {
    case "CRITICAL":
      return { label: "Critical", color: "#EF5350" };
    case "HIGH":
      return { label: "High", color: "#F59E0B" };
    case "MONITOR":
    default:
      return { label: "Monitor", color: "#3DD68C" };
  }
}

/**
 * Draw a deterministic tactical aerial flood scene onto an HTML5 canvas
 * when `/demo/flood.mp4` is unavailable or fails to load.
 */
function renderFloodFallbackFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number
) {
  // Deep floodwater base
  const waterGrad = ctx.createLinearGradient(0, 0, w, h);
  waterGrad.addColorStop(0, "#081826");
  waterGrad.addColorStop(0.55, "#0B2435");
  waterGrad.addColorStop(1, "#06131E");
  ctx.fillStyle = waterGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle contour ripples
  ctx.strokeStyle = "rgba(34, 211, 238, 0.14)";
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) {
    const yBase = (i / 14) * h;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 24) {
      const wave =
        Math.sin(x * 0.022 + t * 1.1 + i * 0.8) * 5 +
        Math.cos(x * 0.011 - t * 0.7 + i) * 3;
      if (x === 0) ctx.moveTo(x, yBase + wave);
      else ctx.lineTo(x, yBase + wave);
    }
    ctx.stroke();
  }

  // Partially submerged corridor highway (diagonal band)
  ctx.save();
  ctx.strokeStyle = "rgba(51, 65, 85, 0.72)";
  ctx.lineWidth = h * 0.15;
  ctx.beginPath();
  ctx.moveTo(w * 0.02, h * 0.88);
  ctx.quadraticCurveTo(w * 0.48, h * 0.62, w * 0.98, h * 0.48);
  ctx.stroke();

  // Submerged dashed lane line
  ctx.strokeStyle = "rgba(148, 163, 184, 0.32)";
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 14]);
  ctx.beginPath();
  ctx.moveTo(w * 0.02, h * 0.88);
  ctx.quadraticCurveTo(w * 0.48, h * 0.62, w * 0.98, h * 0.48);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Flooded rooftop cluster (upper-right)
  ctx.fillStyle = "#1E293B";
  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.fillRect(w * 0.54, h * 0.21, w * 0.22, h * 0.19);
  ctx.strokeRect(w * 0.54, h * 0.21, w * 0.22, h * 0.19);

  // Inner roof parapet & tin roof detail
  ctx.fillStyle = "#334155";
  ctx.fillRect(w * 0.56, h * 0.23, w * 0.18, h * 0.15);
  ctx.fillStyle = "#475569";
  ctx.fillRect(w * 0.57, h * 0.24, w * 0.08, h * 0.06);

  // People silhouettes on rooftop
  const dots: [number, number][] = [
    [0.6, 0.31],
    [0.63, 0.3],
    [0.66, 0.32],
    [0.69, 0.29],
    [0.62, 0.34],
  ];
  for (const [dx, dy] of dots) {
    ctx.fillStyle = "#F59E0B";
    ctx.beginPath();
    ctx.arc(w * dx, h * dy, 3.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Secondary submerged tin shed (left)
  ctx.fillStyle = "#1E293B";
  ctx.fillRect(w * 0.13, h * 0.28, w * 0.14, h * 0.11);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
  ctx.strokeRect(w * 0.13, h * 0.28, w * 0.14, h * 0.11);

  // Small rescue boat moving gently
  const boatX = w * 0.29 + Math.sin(t * 0.45) * 14;
  const boatY = h * 0.63 + Math.cos(t * 0.65) * 4;
  ctx.save();
  ctx.translate(boatX, boatY);
  ctx.rotate(-0.18);
  // Wake ripples
  ctx.strokeStyle = "rgba(34, 211, 238, 0.35)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-26, -6);
  ctx.lineTo(-48, -14);
  ctx.moveTo(-26, 6);
  ctx.lineTo(-48, 14);
  ctx.stroke();
  // Hull
  ctx.fillStyle = "#0F172A";
  ctx.strokeStyle = "#F59E0B";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.quadraticCurveTo(12, -10, -24, -7);
  ctx.lineTo(-28, 0);
  ctx.lineTo(-24, 7);
  ctx.quadraticCurveTo(12, 10, 28, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Subtle drone crosshair & corner telemetry marks
  ctx.strokeStyle = "rgba(34, 211, 238, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 14, h / 2);
  ctx.lineTo(w / 2 - 4, h / 2);
  ctx.moveTo(w / 2 + 4, h / 2);
  ctx.lineTo(w / 2 + 14, h / 2);
  ctx.moveTo(w / 2, h / 2 - 14);
  ctx.lineTo(w / 2, h / 2 - 4);
  ctx.moveTo(w / 2, h / 2 + 4);
  ctx.lineTo(w / 2, h / 2 + 14);
  ctx.stroke();

  // Scan label inside frame
  ctx.fillStyle = "rgba(241, 245, 249, 0.72)";
  ctx.font = "11px monospace";
  ctx.fillText("UAV-SIM // SURMA CORRIDOR ALT 42M", 12, 20);
}

function resizeSourceToJpegDataUrl(
  source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
  srcWidth: number,
  srcHeight: number
): string {
  const safeW = Math.max(1, srcWidth);
  const safeH = Math.max(1, srcHeight);
  const scale = safeW > MAX_RESIZE_WIDTH ? MAX_RESIZE_WIDTH / safeW : 1;
  const targetW = Math.max(1, Math.round(safeW * scale));
  const targetH = Math.max(1, Math.round(safeH * scale));

  const offscreen = document.createElement("canvas");
  offscreen.width = targetW;
  offscreen.height = targetH;
  const ctx = offscreen.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context unavailable");
  }
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return offscreen.toDataURL("image/jpeg", JPEG_QUALITY);
}

export default function AerialScanner({
  open,
  onClose,
  onPinned,
}: AerialScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadImgRef = useRef<HTMLImageElement | null>(null);
  const uploadUrlRef = useRef<string | null>(null);

  const [inputMode, setInputMode] = useState<"video" | "upload">("video");
  const [videoFailed, setVideoFailed] = useState(false);

  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<FrameAnalysisResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const [anchorId, setAnchorId] = useState<string>(ANCHOR_PRESETS[0].id);
  const [pinning, setPinning] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const selectedAnchor =
    ANCHOR_PRESETS.find((p) => p.id === anchorId) ?? ANCHOR_PRESETS[0];

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (uploadUrlRef.current) {
        URL.revokeObjectURL(uploadUrlRef.current);
        uploadUrlRef.current = null;
      }
    };
  }, []);

  // Animated canvas fallback when /demo/flood.mp4 fails to load
  useEffect(() => {
    if (!open || inputMode !== "video" || !videoFailed || capturedUrl) return;
    const canvas = fallbackCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - start) / 1000;
      renderFloodFallbackFrame(ctx, canvas.width, canvas.height, elapsed);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [open, inputMode, videoFailed, capturedUrl]);

  const runAnalysis = useCallback(
    async (dataUrl: string) => {
      setCapturedUrl(dataUrl);
      setAnalysis(null);
      setAnalyzeError(null);
      setPinError(null);
      setAnalyzing(true);
      try {
        const res = await fetch("/api/analyze-frame", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: dataUrl,
            mimeType: "image/jpeg",
            areaLabel: selectedAnchor.areaLabel,
          }),
        });
        const json = (await res.json()) as FrameAnalysisResult & {
          error?: string;
        };
        if (!res.ok || !Array.isArray(json.detections)) {
          setAnalyzeError(json.error ?? "Frame analysis failed");
          return;
        }
        setAnalysis(json);
      } catch {
        setAnalyzeError("Network error while analyzing frame");
      } finally {
        setAnalyzing(false);
      }
    },
    [selectedAnchor.areaLabel]
  );

  const handleAnalyzeActiveFrame = useCallback(() => {
    setAnalyzeError(null);
    setPinError(null);

    try {
      if (inputMode === "upload") {
        const img = uploadImgRef.current;
        if (!img || !img.complete || img.naturalWidth === 0) {
          setUploadError("Image is not ready or format could not be decoded.");
          return;
        }
        const dataUrl = resizeSourceToJpegDataUrl(
          img,
          img.naturalWidth,
          img.naturalHeight
        );
        void runAnalysis(dataUrl);
        return;
      }

      if (videoFailed) {
        const canvas = fallbackCanvasRef.current;
        if (!canvas) {
          setAnalyzeError("Fallback scene unavailable");
          return;
        }
        const dataUrl = resizeSourceToJpegDataUrl(
          canvas,
          canvas.width,
          canvas.height
        );
        void runAnalysis(dataUrl);
        return;
      }

      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0) {
        // Video not decoded yet; trigger fallback cleanly
        setVideoFailed(true);
        return;
      }
      video.pause();
      const dataUrl = resizeSourceToJpegDataUrl(
        video,
        video.videoWidth,
        video.videoHeight
      );
      void runAnalysis(dataUrl);
    } catch {
      setAnalyzeError("Could not capture frame from active media source");
    }
  }, [inputMode, videoFailed, runAnalysis]);

  const handleFileChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      // Reset input so selecting the same file again fires onChange
      e.target.value = "";
      if (!file) return;

      setUploadError(null);
      setAnalyzeError(null);
      setPinError(null);
      setCapturedUrl(null);
      setAnalysis(null);

      if (uploadUrlRef.current) {
        URL.revokeObjectURL(uploadUrlRef.current);
        uploadUrlRef.current = null;
      }

      const objectUrl = URL.createObjectURL(file);
      uploadUrlRef.current = objectUrl;
      setUploadedUrl(objectUrl);
      setUploadedName(file.name);
      setInputMode("upload");
    },
    []
  );

  const handleUploadImgError = useCallback(() => {
    setUploadError(
      "Browser could not decode this image format (e.g. HEIC on Linux). Try JPEG, PNG, or WebP."
    );
  }, []);

  const handleBackToVideo = useCallback(() => {
    setInputMode("video");
    setUploadError(null);
    setAnalyzeError(null);
    setPinError(null);
    setCapturedUrl(null);
    setAnalysis(null);
  }, []);

  const handleClearRescan = useCallback(() => {
    setCapturedUrl(null);
    setAnalysis(null);
    setAnalyzeError(null);
    setPinError(null);
    if (inputMode === "video" && !videoFailed && videoRef.current) {
      void videoRef.current.play().catch(() => {
        // autoplay may be blocked until user clicks play
      });
    }
  }, [inputMode, videoFailed]);

  const handlePinToMap = useCallback(async () => {
    if (!analysis || pinning) return;
    setPinning(true);
    setPinError(null);

    try {
      const jitterLng = (Math.random() - 0.5) * 0.008;
      const jitterLat = (Math.random() - 0.5) * 0.006;
      const [baseLng, baseLat] = selectedAnchor.coordinates;
      const headcount = Math.max(
        1,
        Math.min(100, Math.round(analysis.estimatedPeople || 1))
      );

      const message = `Aerial AI scan (${selectedAnchor.label}): ${analysis.summary}`;

      const res = await fetch("/api/sos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Aerial AI Recon",
          message,
          headcount,
          lng: Number((baseLng + jitterLng).toFixed(5)),
          lat: Number((baseLat + jitterLat).toFixed(5)),
          areaLabel: selectedAnchor.areaLabel,
          source: "aerial",
        }),
      });

      const json = (await res.json()) as {
        alert?: SosAlert;
        storageMode?: StorageMode;
        error?: string;
      };

      if (!res.ok || !json.alert) {
        setPinError(json.error ?? "Failed to create aerial SOS alert");
        return;
      }

      onPinned(json.alert, json.storageMode);
      onClose();
    } catch {
      setPinError("Network error while pinning detection to map");
    } finally {
      setPinning(false);
    }
  }, [analysis, pinning, selectedAnchor, onPinned, onClose]);

  if (!open) return null;

  const severity = analysis ? severityMeta(analysis.severity) : null;

  return (
    <aside
      aria-label="Aerial AI Scanner"
      className="aquagrid-scroll absolute right-3 top-[68px] z-30 flex max-h-[calc(100vh-88px)] w-[400px] max-w-[92vw] flex-col overflow-y-auto rounded-3xl border border-[var(--hairline)] bg-[var(--bg-surface)]/95 text-[var(--text-primary)] shadow-2xl backdrop-blur-sm sm:w-[416px]"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-[var(--bg-surface)]/95 px-4 pb-3 pt-4 backdrop-blur-sm">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-primary)]">
            <ScanSearch className="h-4.5 w-4.5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 leading-tight">
            <h2 className="text-[15px] font-normal tracking-tight">
              Aerial{" "}
              <span className="font-light text-[var(--text-secondary)]">
                AI Scanner
              </span>
            </h2>
            <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
              Drone &amp; photo analysis
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Aerial AI Scanner"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      </div>

      <div className="flex flex-col gap-3 px-4 pb-4">
        {/* Input mode switcher */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleBackToVideo}
              aria-pressed={inputMode === "video"}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[12.5px] transition-opacity hover:opacity-90 ${
                inputMode === "video"
                  ? "bg-[var(--accent-solid)] font-medium text-[var(--accent-solid-ink)]"
                  : "bg-[var(--bg-elevated)]/85 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Video className="h-4 w-4" strokeWidth={1.75} />
              <span>Video Feed</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-pressed={inputMode === "upload"}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[12.5px] transition-opacity hover:opacity-90 ${
                inputMode === "upload"
                  ? "bg-[var(--accent-solid)] font-medium text-[var(--accent-solid-ink)]"
                  : "bg-[var(--bg-elevated)]/85 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Upload className="h-4 w-4" strokeWidth={1.75} />
              <span>Upload Photo</span>
            </button>
          </div>

          {inputMode === "upload" && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--bg-elevated)] px-3 text-[12px] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Replace</span>
              </button>
              <button
                type="button"
                onClick={handleBackToVideo}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--bg-elevated)] px-3 text-[12px] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Back to Video</span>
              </button>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {/* Media stage */}
        <div className="relative overflow-hidden rounded-2xl bg-black/85 ring-1 ring-[var(--hairline)]">
          {capturedUrl ? (
            <div className="relative w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={capturedUrl}
                alt="Captured aerial frame"
                className="block max-h-[250px] w-full bg-black/85 object-contain"
              />

              {/* Percentage-positioned bounding-box overlays from 0-1000 [ymin, xmin, ymax, xmax] */}
              {analysis?.detections.map((det) => {
                const [ymin, xmin, ymax, xmax] = det.box;
                const style = getBoxStyle(det.label);
                const topPct = (ymin / 1000) * 100;
                const leftPct = (xmin / 1000) * 100;
                const heightPct = Math.max(4, ((ymax - ymin) / 1000) * 100);
                const widthPct = Math.max(4, ((xmax - xmin) / 1000) * 100);
                const confPct = Math.round(det.confidence * 100);
                const labelInside = topPct < 9;

                return (
                  <div
                    key={det.id}
                    className="pointer-events-none absolute rounded-md"
                    style={{
                      top: `${topPct}%`,
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      height: `${heightPct}%`,
                      border: `1.5px solid ${style.color}`,
                      backgroundColor: style.fill,
                    }}
                  >
                    <span
                      className="absolute left-0 inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-[#111518]/90 px-1.5 py-0.5 text-[10px] font-medium leading-none tabular-nums text-white"
                      style={
                        labelInside
                          ? { top: 2 }
                          : { top: -18 }
                      }
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: style.color }}
                      />
                      {style.tag}
                      {det.count > 1 ? ` ×${det.count}` : ""} {confPct}%
                    </span>
                  </div>
                );
              })}

              {analyzing && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-black/55 backdrop-blur-sm">
                  <Loader2
                    className="h-6 w-6 animate-spin text-white"
                    strokeWidth={1.75}
                  />
                  <span className="text-[12.5px] font-medium text-white">
                    Analyzing frame…
                  </span>
                </div>
              )}
            </div>
          ) : inputMode === "upload" ? (
            <div className="relative flex min-h-[210px] w-full flex-col items-center justify-center bg-[var(--bg-elevated)]/50">
              {uploadedUrl && !uploadError ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    ref={uploadImgRef}
                    src={uploadedUrl}
                    alt={uploadedName ?? "Uploaded flood photo"}
                    onError={handleUploadImgError}
                    className="block max-h-[250px] w-full object-contain"
                  />
                  {uploadedName && (
                    <div className="w-full truncate bg-[var(--bg-surface)]/90 px-3 py-1.5 font-mono text-[10.5px] text-[var(--text-muted)]">
                      {uploadedName}
                    </div>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="m-3 flex w-[calc(100%-24px)] flex-col items-center gap-2 rounded-2xl border border-dashed border-[var(--hairline)] px-4 py-9 text-center transition-colors hover:bg-[var(--bg-elevated)]/60"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                    <Upload className="h-4.5 w-4.5" strokeWidth={1.75} />
                  </span>
                  <span className="text-[13px] font-medium text-[var(--text-primary)]">
                    Choose a flood photo
                  </span>
                  <span className="text-[12px] text-[var(--text-muted)]">
                    JPG, PNG, or WebP works best
                  </span>
                </button>
              )}
            </div>
          ) : videoFailed ? (
            <div className="relative w-full">
              <canvas
                ref={fallbackCanvasRef}
                width={640}
                height={360}
                className="block aspect-video w-full"
              />
              <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#111518]/85 px-2.5 py-1 text-[11px] text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
                Simulated feed
              </span>
            </div>
          ) : (
            <video
              ref={videoRef}
              src="/demo/flood.mp4"
              muted
              loop
              playsInline
              controls
              onError={() => setVideoFailed(true)}
              className="block aspect-video w-full bg-black/85 object-cover"
            />
          )}
        </div>

        {/* Inline errors */}
        {(uploadError || analyzeError || pinError) && (
          <div className="flex items-start gap-2 rounded-xl bg-[#EF5350]/12 px-3.5 py-3 text-[12.5px] leading-snug text-[#EF5350]">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={1.75}
            />
            <span>
              {uploadError ?? analyzeError ?? pinError}
              {uploadError ? " Try a JPG, PNG, or WebP screenshot." : ""}
            </span>
          </div>
        )}

        {/* Analyze / Re-scan */}
        {!capturedUrl ? (
          <button
            type="button"
            onClick={handleAnalyzeActiveFrame}
            disabled={
              analyzing ||
              (inputMode === "upload" &&
                (!uploadedUrl || Boolean(uploadError)))
            }
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-solid)] text-[13.5px] font-medium text-[var(--accent-solid-ink)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {analyzing ? (
              <>
                <Loader2 className="h-4.5 w-4.5 animate-spin" strokeWidth={1.75} />
                <span>Analyzing frame…</span>
              </>
            ) : (
              <>
                <ScanEye className="h-4.5 w-4.5" strokeWidth={1.75} />
                <span>Analyze Current Frame</span>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleClearRescan}
            disabled={analyzing || pinning}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--bg-elevated)] text-[13px] font-medium text-[var(--text-primary)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            <span>Clear / Re-scan</span>
          </button>
        )}

        {/* Detection summary & pin controls */}
        {analysis && severity && (
          <div className="flex flex-col gap-3">
            <div className="rounded-2xl bg-[var(--bg-elevated)]/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: severity.color }}
                  />
                  {severity.label}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {analysis.aiSource === "gemini" ? "Gemini" : "Fallback"}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-[var(--bg-canvas)]/55 px-2.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                    People
                  </div>
                  <div className="mt-1 text-[17px] font-light leading-none tabular-nums">
                    {analysis.estimatedPeople}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--bg-canvas)]/55 px-2.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <Waves className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Severity
                  </div>
                  <div
                    className="mt-1 text-[15px] font-normal leading-none"
                    style={{ color: severity.color }}
                  >
                    {severity.label}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--bg-canvas)]/55 px-2.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                    <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Detected
                  </div>
                  <div className="mt-1 text-[17px] font-light leading-none tabular-nums">
                    {analysis.detections.length}
                  </div>
                </div>
              </div>

              <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                {analysis.summary}
              </p>
              <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--text-muted)]">
                Recommended: {analysis.recommendedAction}
              </p>

              {analysis.detections.length > 0 && (
                <div className="mt-3 space-y-1">
                  {analysis.detections.map((det) => {
                    const style = getBoxStyle(det.label);
                    return (
                      <div
                        key={det.id}
                        className="flex items-center justify-between rounded-lg bg-[var(--bg-canvas)]/45 px-2.5 py-1.5 text-[12px]"
                      >
                        <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: style.color }}
                          />
                          {style.tag}
                          {det.count > 1 && (
                            <span className="tabular-nums text-[var(--text-muted)]">
                              ×{det.count}
                            </span>
                          )}
                        </span>
                        <span className="font-medium tabular-nums">
                          {Math.round(det.confidence * 100)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Anchor selector */}
            <div>
              <p className="mb-2 text-[12px] text-[var(--text-secondary)]">
                Pin location
              </p>
              <div className="flex gap-1.5">
                {ANCHOR_PRESETS.map((preset) => {
                  const active = preset.id === anchorId;
                  const shortLabel = preset.label
                    .replace(" Surma Bank", "")
                    .replace(" Bazar", "")
                    .replace(" Town", "");
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setAnchorId(preset.id)}
                      aria-pressed={active}
                      title={preset.label}
                      className={`h-9 flex-1 rounded-xl px-2 text-[12.5px] transition-opacity hover:opacity-90 ${
                        active
                          ? "bg-[var(--accent-solid)] font-medium text-[var(--accent-solid-ink)]"
                          : "bg-[var(--bg-elevated)]/85 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {shortLabel}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                {selectedAnchor.label} ·{" "}
                {selectedAnchor.coordinates[1].toFixed(5)}° N,{" "}
                {selectedAnchor.coordinates[0].toFixed(5)}° E
              </p>
            </div>

            {/* Pin + Re-scan */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handlePinToMap()}
                disabled={pinning}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#EF5350] text-[13px] font-medium text-white transition-colors hover:bg-[#E53935] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {pinning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                    <span>Pinning to map…</span>
                  </>
                ) : (
                  <>
                    <MapPinPlus className="h-4 w-4" strokeWidth={1.75} />
                    <span>Pin Detection to Map</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleClearRescan}
                disabled={analyzing || pinning}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--bg-elevated)] px-3.5 text-[13px] font-medium text-[var(--text-primary)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
                <span>Re-scan</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
