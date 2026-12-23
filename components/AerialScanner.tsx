"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  MapPin,
  RotateCcw,
  Scan,
  Upload,
  Video,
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
  border: string;
  badgeBg: string;
  text: string;
  tag: string;
} {
  switch (label) {
    case "person":
      return {
        border: "border-[#EF4444]",
        badgeBg: "bg-[#EF4444]",
        text: "text-[#050A12]",
        tag: "PERSON",
      };
    case "vehicle":
      return {
        border: "border-[#EF4444]",
        badgeBg: "bg-[#EF4444]",
        text: "text-[#050A12]",
        tag: "VEHICLE",
      };
    case "boat":
      return {
        border: "border-[#F59E0B]",
        badgeBg: "bg-[#F59E0B]",
        text: "text-[#050A12]",
        tag: "BOAT",
      };
    case "rooftop_group":
      return {
        border: "border-[#F59E0B]",
        badgeBg: "bg-[#F59E0B]",
        text: "text-[#050A12]",
        tag: "ROOFTOP",
      };
    case "flooded_road":
    default:
      return {
        border: "border-[#22D3EE]",
        badgeBg: "bg-[#22D3EE]",
        text: "text-[#050A12]",
        tag: "WATER",
      };
  }
}

function getSeverityClasses(severity: PriorityLevel): string {
  switch (severity) {
    case "CRITICAL":
      return "border-[#EF4444]/40 bg-[#EF4444]/15 text-[#EF4444]";
    case "HIGH":
      return "border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]";
    case "MONITOR":
    default:
      return "border-[#22D3EE]/35 bg-[#22D3EE]/12 text-[#22D3EE]";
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

  return (
    <aside
      aria-label="Aerial AI Scanner"
      className="thin-scrollbar absolute top-2 right-3 z-30 flex w-[430px] max-w-[94vw] max-h-[calc(100vh-56px)] flex-col overflow-y-auto rounded-md border border-slate-400/15 bg-[#0A111D]/94 text-[#F1F5F9] backdrop-blur-sm"
    >
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-400/15 bg-[#0A111D]/96 px-3 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#22D3EE]/35 bg-[#22D3EE]/10">
            <Camera className="h-3.5 w-3.5 text-[#22D3EE]" strokeWidth={1.75} />
          </div>
          <div className="leading-tight min-w-0">
            <h2 className="text-xs font-semibold tracking-tight text-[#F1F5F9]">
              Aerial AI Scanner
            </h2>
            <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-slate-400">
              Drone &amp; Photo Recon
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Aerial AI Scanner"
          className="flex h-6 w-6 items-center justify-center rounded border border-slate-400/15 bg-[#101A2B]/80 text-slate-400 hover:border-slate-400/35 hover:text-[#F1F5F9] transition-colors"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>

      <div className="flex flex-col gap-3 p-3">
        {/* Input Mode Toolbar */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 rounded border border-slate-400/15 bg-[#050A12]/70 p-0.5">
            <button
              type="button"
              onClick={handleBackToVideo}
              className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-[10px] font-medium transition-colors ${
                inputMode === "video"
                  ? "border border-[#22D3EE]/35 bg-[#101A2B] text-[#22D3EE]"
                  : "border border-transparent text-slate-400 hover:text-[#F1F5F9]"
              }`}
            >
              <Video className="h-3 w-3" strokeWidth={1.75} />
              <span>Video Feed</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-[10px] font-medium transition-colors ${
                inputMode === "upload"
                  ? "border border-[#22D3EE]/35 bg-[#101A2B] text-[#22D3EE]"
                  : "border border-transparent text-slate-400 hover:text-[#F1F5F9]"
              }`}
            >
              <Upload className="h-3 w-3" strokeWidth={1.75} />
              <span>Upload Photo</span>
            </button>
          </div>

          {inputMode === "upload" && (
            <button
              type="button"
              onClick={handleBackToVideo}
              className="inline-flex items-center gap-1 rounded border border-slate-400/15 bg-[#101A2B] px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-[#22D3EE]/35 hover:text-[#22D3EE] transition-colors"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              <span>Back to Video</span>
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {/* Viewport: Captured Snapshot + Bounding Boxes OR Live Feed / Upload Preview */}
        <div className="relative overflow-hidden rounded border border-slate-400/15 bg-[#050A12]">
          {capturedUrl ? (
            <div className="relative w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={capturedUrl}
                alt="Captured aerial frame"
                className="block w-full h-auto max-h-[250px] object-contain bg-[#050A12]"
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

                return (
                  <div
                    key={det.id}
                    className={`pointer-events-none absolute border-2 ${style.border}`}
                    style={{
                      top: `${topPct}%`,
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      height: `${heightPct}%`,
                    }}
                  >
                    <span
                      className={`absolute -top-4 left-0 inline-flex items-center gap-1 whitespace-nowrap rounded-t px-1 py-0.5 font-mono text-[9px] font-semibold leading-none tabular-nums ${style.badgeBg} ${style.text}`}
                    >
                      {style.tag}
                      {det.count > 1 ? ` ×${det.count}` : ""} {confPct}%
                    </span>
                  </div>
                );
              })}

              {analyzing && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#050A12]/72 backdrop-blur-sm">
                  <Loader2
                    className="h-5 w-5 animate-spin text-[#22D3EE]"
                    strokeWidth={1.75}
                  />
                  <span className="font-mono text-[11px] text-[#22D3EE]">
                    Analyzing aerial hazards…
                  </span>
                </div>
              )}
            </div>
          ) : inputMode === "upload" ? (
            <div className="relative flex min-h-[200px] w-full flex-col items-center justify-center bg-[#050A12]">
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
                    <div className="w-full truncate border-t border-slate-400/15 bg-[#0A111D]/90 px-2 py-1 font-mono text-[10px] text-slate-400">
                      {uploadedName}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                  <AlertTriangle
                    className="h-5 w-5 text-[#F59E0B]"
                    strokeWidth={1.75}
                  />
                  <p className="text-xs text-slate-300">
                    {uploadError ?? "Select a flood photo to scan"}
                  </p>
                </div>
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
              <span className="absolute bottom-2 right-2 rounded border border-[#22D3EE]/35 bg-[#050A12]/80 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#22D3EE]">
                Simulated Feed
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
              className="block aspect-video w-full bg-[#050A12] object-cover"
            />
          )}
        </div>

        {/* Inline Error Message */}
        {(uploadError || analyzeError || pinError) && (
          <div className="flex items-start gap-2 rounded border border-[#EF4444]/35 bg-[#EF4444]/10 px-2.5 py-2 text-[11px] text-[#FCA5A5]">
            <AlertTriangle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EF4444]"
              strokeWidth={1.75}
            />
            <span>{uploadError ?? analyzeError ?? pinError}</span>
          </div>
        )}

        {/* Capture / Analyze OR Clear / Re-scan Actions */}
        {!capturedUrl ? (
          <button
            type="button"
            onClick={handleAnalyzeActiveFrame}
            disabled={analyzing || (inputMode === "upload" && (!uploadedUrl || Boolean(uploadError)))}
            className="inline-flex h-9 w-full items-center justify-center gap-2 rounded border border-[#22D3EE]/45 bg-[#22D3EE]/15 px-3 text-xs font-medium text-[#22D3EE] hover:bg-[#22D3EE]/25 disabled:cursor-not-allowed disabled:opacity-45 transition-colors"
          >
            <Scan className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Analyze Current Frame</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleClearRescan}
            disabled={analyzing || pinning}
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded border border-slate-400/20 bg-[#101A2B] px-3 text-[11px] font-medium text-slate-200 hover:border-[#22D3EE]/40 hover:text-[#22D3EE] disabled:opacity-50 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Clear / Re-scan</span>
          </button>
        )}

        {/* Detection Summary & Pin-to-Map Controls */}
        {analysis && (
          <div className="flex flex-col gap-2.5 border-t border-slate-400/15 pt-2.5">
            {/* Badges Row */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${getSeverityClasses(
                    analysis.severity
                  )}`}
                >
                  {analysis.severity}
                </span>
                <span className="rounded border border-slate-400/15 bg-[#101A2B] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                  {analysis.aiSource === "gemini" ? "Gemini" : "Fallback"}
                </span>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded border border-slate-400/15 bg-[#101A2B] px-2 py-0.5 font-mono text-[10px] tabular-nums">
                <span className="uppercase tracking-wider text-slate-400">
                  Est. People
                </span>
                <span className="font-semibold text-[#F1F5F9]">
                  {analysis.estimatedPeople}
                </span>
              </div>
            </div>

            {/* Summary & Recommended Action */}
            <div className="rounded border border-slate-400/15 bg-[#050A12]/60 px-2.5 py-2">
              <p className="text-xs leading-relaxed text-[#F1F5F9]">
                {analysis.summary}
              </p>
              <p className="mt-1 font-mono text-[10px] text-[#22D3EE]">
                Action: {analysis.recommendedAction}
              </p>
            </div>

            {/* Compact Detection List */}
            <div className="divide-y divide-slate-400/10 rounded border border-slate-400/15 bg-[#050A12]/40">
              {analysis.detections.map((det) => {
                const style = getBoxStyle(det.label);
                return (
                  <div
                    key={det.id}
                    className="flex items-center justify-between px-2.5 py-1.5 font-mono text-[10px]"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-sm ${style.badgeBg}`}
                      />
                      <span className="uppercase tracking-wider text-slate-200">
                        {det.label.replace("_", " ")}
                      </span>
                      {det.count > 1 && (
                        <span className="text-slate-400 tabular-nums">
                          ×{det.count}
                        </span>
                      )}
                    </div>
                    <span className="text-slate-300 tabular-nums">
                      {Math.round(det.confidence * 100)}%
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Anchor Preset Selector */}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="aerial-anchor-select"
                className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400"
              >
                <MapPin className="h-3 w-3 text-[#22D3EE]" strokeWidth={1.75} />
                <span>Capture Location Anchor</span>
              </label>
              <select
                id="aerial-anchor-select"
                value={anchorId}
                onChange={(e) => setAnchorId(e.target.value)}
                className="h-8 w-full rounded border border-slate-400/20 bg-[#101A2B] px-2 font-mono text-[11px] text-[#F1F5F9] focus:border-[#22D3EE]/50 focus:outline-none"
              >
                {ANCHOR_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label} ({preset.coordinates[1].toFixed(3)},{" "}
                    {preset.coordinates[0].toFixed(3)})
                  </option>
                ))}
              </select>
            </div>

            {/* Primary Pin-to-Map CTA */}
            <button
              type="button"
              onClick={() => void handlePinToMap()}
              disabled={pinning}
              className="inline-flex h-9 w-full items-center justify-center gap-2 rounded border border-[#EF4444]/60 bg-[#EF4444] px-3 text-xs font-semibold text-[#F1F5F9] shadow-[0_0_16px_rgba(239,68,68,0.28)] hover:bg-[#DC2626] disabled:opacity-60 transition-colors"
            >
              {pinning ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
                  <span>Pinning SOS to Map…</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Pin Detection to Map</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
