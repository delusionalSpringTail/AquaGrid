"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  Building2,
  ChevronLeft,
  ChevronRight,
  Contrast,
  Droplets,
  QrCode,
  RefreshCw,
  RotateCcw,
  ScanEye,
} from "lucide-react";
import RiverChart from "@/components/RiverChart";
import DispatchPanel, { DispatchDetailCard } from "@/components/DispatchPanel";
import QrModal from "@/components/QrModal";
import AerialScanner from "@/components/AerialScanner";
import FacilitiesPopover, { type FacilityPatch } from "@/components/FacilitiesPopover";
import type { CameraPreset } from "@/components/CommandMap";
import type { PreferredDispatchMode } from "@/lib/routing";
import type {
  FacilitiesState,
  RescueDispatch,
  RiverForecastResponse,
  SosAlert,
  StorageMode,
} from "@/lib/types";

const CommandMap = dynamic(() => import("@/components/CommandMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)]">
      <div className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
        <span className="h-2 w-2 rounded-full bg-[#38BDF8] animate-pulse" />
        Loading Surma corridor map…
      </div>
    </div>
  ),
});

const CAMERA_OPTIONS: { id: CameraPreset; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "sylhet", label: "Sylhet" },
  { id: "chhatak", label: "Chhatak" },
  { id: "sunamganj", label: "Sunamganj" },
];

type FloodStageBadge = {
  label: "NORMAL" | "WATCH" | "WARNING" | "SEVERE";
  classes: string;
};

function getFloodStageBadge(levelM: number): FloodStageBadge {
  if (levelM >= 2.1) {
    return {
      label: "SEVERE",
      classes: "bg-[#EF5350]/15 text-[#EF5350]",
    };
  }
  if (levelM >= 1.3) {
    return {
      label: "WARNING",
      classes: "bg-[#F59E0B]/15 text-[#F59E0B]",
    };
  }
  if (levelM >= 0.7) {
    return {
      label: "WATCH",
      classes: "bg-[#38BDF8]/15 text-[#38BDF8]",
    };
  }
  return {
    label: "NORMAL",
    classes: "bg-[#3DD68C]/15 text-[#3DD68C]",
  };
}

export default function DashboardPage() {
  const [alerts, setAlerts] = useState<SosAlert[]>([]);
  const [storageMode, setStorageMode] = useState<StorageMode | null>(null);
  const [floodData, setFloodData] = useState<RiverForecastResponse | null>(null);
  const [floodLoading, setFloodLoading] = useState(true);
  const [floodError, setFloodError] = useState<string | null>(null);

  const [floodLevelM, setFloodLevelM] = useState(1.2);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("overview");
  const [cameraPresetSeq, setCameraPresetSeq] = useState(0);
  const [focusCoord, setFocusCoord] = useState<[number, number] | null>(null);
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [activeDispatch, setActiveDispatch] = useState<RescueDispatch | null>(null);
  const [preferredMode, setPreferredMode] = useState<PreferredDispatchMode>("AUTO");
  const [dispatching, setDispatching] = useState(false);
  const [mutatingAlertId, setMutatingAlertId] = useState<string | null>(null);
  const [railOpen, setRailOpen] = useState(true);
  useEffect(() => {
    if (window.innerWidth < 768) setRailOpen(false);
  }, []);
  const [qrOpen, setQrOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem("aquagrid_theme", next);
      } catch {
        // storage unavailable; theme still applies for this session
      }
      return next;
    });
  }, []);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [facilities, setFacilities] = useState<FacilitiesState | null>(null);
  const [facilitiesOpen, setFacilitiesOpen] = useState(false);

  const fetchFacilities = useCallback(async () => {
    try {
      const res = await fetch("/api/facilities", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as FacilitiesState;
      if (Array.isArray(json.shelters) && Array.isArray(json.depots)) {
        setFacilities(json);
      }
    } catch { /* transient */ }
  }, []);

  const patchFacility = useCallback(
    async (patch: FacilityPatch) => {
      try {
        const res = await fetch("/api/facilities", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const json = (await res.json()) as FacilitiesState;
          setFacilities(json);
        }
      } catch { /* transient */ }
    },
    []
  );

  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setNotice(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const fetchAlerts = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch("/api/sos", {
        cache: "no-store",
        signal,
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        alerts?: SosAlert[];
        storageMode?: StorageMode;
      };
      if (Array.isArray(json.alerts)) {
        setAlerts(json.alerts);
      }
      if (json.storageMode === "mongodb" || json.storageMode === "memory") {
        setStorageMode(json.storageMode);
      }
    } catch {
      // ignore transient abort/network errors during polling
    }
  }, []);

  // 2-second polling paused when tab is hidden
  useEffect(() => {
    const controller = new AbortController();
    void fetchAlerts(controller.signal);
    void fetchFacilities();

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchAlerts();
        void fetchFacilities();
      }
    }, 2000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchAlerts();
        void fetchFacilities();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fetchAlerts, fetchFacilities]);

  // Fetch Surma River discharge forecast once on mount
  useEffect(() => {
    const controller = new AbortController();
    async function loadFlood() {
      setFloodLoading(true);
      setFloodError(null);
      try {
        const res = await fetch("/api/flood", { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = (await res.json()) as RiverForecastResponse;
        setFloodData(json);
      } catch (err) {
        if (controller.signal.aborted) return;
        setFloodError(err instanceof Error ? err.message : "Forecast unavailable");
      } finally {
        if (!controller.signal.aborted) {
          setFloodLoading(false);
        }
      }
    }
    void loadFlood();
    return () => controller.abort();
  }, []);

  const counts = useMemo(() => {
    let critical = 0;
    let open = 0;
    let rescued = 0;
    for (const a of alerts) {
      if (a.status === "RESCUED") {
        rescued += 1;
      } else {
        open += 1;
        if (a.priority === "CRITICAL") critical += 1;
      }
    }
    return { critical, open, rescued };
  }, [alerts]);

  const selectedAlert = useMemo(
    () => alerts.find((a) => a._id === selectedAlertId) ?? null,
    [alerts, selectedAlertId]
  );

  const stageBadge = getFloodStageBadge(floodLevelM);
  const sliderPct = Math.round((floodLevelM / 3.5) * 100);

  const handleSelectPreset = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    setCameraPresetSeq((n) => n + 1);
  }, []);

  const handleSelectAlert = useCallback((alert: SosAlert) => {
    setSelectedAlertId(alert._id);
    setFocusCoord(alert.location.coordinates);
    setRailOpen(true);
    setScannerOpen(false);
  }, []);

  const handleAerialPinned = useCallback(
    (alert: SosAlert, mode?: StorageMode) => {
      setAlerts((prev) => {
        if (prev.some((a) => a._id === alert._id)) return prev;
        return [alert, ...prev];
      });
      if (mode === "mongodb" || mode === "memory") {
        setStorageMode(mode);
      }
      setSelectedAlertId(alert._id);
      setFocusCoord(alert.location.coordinates);
      setRailOpen(true);
      showNotice("Aerial detection pinned to map");
      void fetchAlerts();
      void fetchFacilities();
    },
    [fetchAlerts, fetchFacilities, showNotice]
  );

  const handleJumpToAlertId = useCallback(
    (alertId: string) => {
      const target = alerts.find((a) => a._id === alertId);
      if (target) {
        handleSelectAlert(target);
      }
    },
    [alerts, handleSelectAlert]
  );

  const handleDispatch = useCallback(
    async (alertId: string, modeOverride?: PreferredDispatchMode) => {
      if (dispatching) return;
      const modeToUse = modeOverride ?? preferredMode;
      setDispatching(true);
      try {
        const res = await fetch("/api/dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            alertId,
            floodLevelM,
            preferredMode: modeToUse,
          }),
        });
        const json = (await res.json()) as {
          dispatch?: RescueDispatch;
          alert?: SosAlert;
          storageMode?: StorageMode;
          error?: string;
        };
        if (!res.ok || !json.dispatch) {
          showNotice(json.error ?? "Dispatch failed");
          return;
        }
        setActiveDispatch(json.dispatch);
        if (json.alert) {
          const updated = json.alert;
          setAlerts((prev) => prev.map((a) => (a._id === updated._id ? updated : a)));
        }
        if (json.storageMode === "mongodb" || json.storageMode === "memory") {
          setStorageMode(json.storageMode);
        }
        setSelectedAlertId(alertId);

        const d = json.dispatch;
        if (d.rerouted) {
          showNotice(
            `Rerouted (${d.vehicleMode}) — avoided ${d.floodedSegmentsAvoided} flooded road${
              d.floodedSegmentsAvoided === 1 ? "" : "s"
            }`
          );
        } else {
          showNotice(`${d.vehicleMode} dispatched · ETA ${d.etaMinutes} min`);
        }
      } catch {
        showNotice("Dispatch failed — network error");
      } finally {
        setDispatching(false);
      }
    },
    [dispatching, preferredMode, floodLevelM, showNotice]
  );

  const handleMarkRescued = useCallback(
    async (alertId: string) => {
      if (mutatingAlertId) return;
      setMutatingAlertId(alertId);
      try {
        const res = await fetch(`/api/sos/${encodeURIComponent(alertId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "RESCUED" }),
        });
        const json = (await res.json()) as {
          alert?: SosAlert;
          storageMode?: StorageMode;
          error?: string;
        };
        if (!res.ok || !json.alert) {
          showNotice(json.error ?? "Status update failed");
          return;
        }
        const updated = json.alert;
        setAlerts((prev) => prev.map((a) => (a._id === updated._id ? updated : a)));
        if (json.storageMode === "mongodb" || json.storageMode === "memory") {
          setStorageMode(json.storageMode);
        }
        if (activeDispatch?.alertId === alertId) {
          setActiveDispatch(null);
        }
        showNotice(`Marked rescued — ${updated.name}`);
      } catch {
        showNotice("Update failed — network error");
      } finally {
        setMutatingAlertId(null);
      }
    },
    [mutatingAlertId, activeDispatch, showNotice]
  );

  const handleDeleteAlert = useCallback(
    async (alertId: string) => {
      if (mutatingAlertId) return;
      setMutatingAlertId(alertId);
      try {
        const res = await fetch(`/api/sos/${encodeURIComponent(alertId)}`, {
          method: "DELETE",
        });
        const json = (await res.json()) as {
          ok?: boolean;
          storageMode?: StorageMode;
          error?: string;
        };
        if (!res.ok) {
          showNotice(json.error ?? "Delete failed");
          return;
        }
        setAlerts((prev) => prev.filter((a) => a._id !== alertId));
        if (selectedAlertId === alertId) {
          setSelectedAlertId(null);
        }
        if (activeDispatch?.alertId === alertId) {
          setActiveDispatch(null);
        }
        if (json.storageMode === "mongodb" || json.storageMode === "memory") {
          setStorageMode(json.storageMode);
        }
        showNotice("SOS alert removed");
      } catch {
        showNotice("Delete failed — network error");
      } finally {
        setMutatingAlertId(null);
      }
    },
    [mutatingAlertId, selectedAlertId, activeDispatch, showNotice]
  );

  const waterChangedForDispatch =
    Boolean(activeDispatch) &&
    Math.abs(floodLevelM - (activeDispatch?.floodLevelM ?? floodLevelM)) >= 0.05;

  const handleResetDemo = useCallback(async () => {
    if (resetting) return;
    setResetting(true);
    try {
      const res = await fetch("/api/seed", { method: "POST" });
      if (!res.ok) {
        showNotice("Reset failed — try again");
        return;
      }
      const json = (await res.json()) as {
        alerts?: SosAlert[];
        storageMode?: StorageMode;
        seededCount?: number;
      };
      if (Array.isArray(json.alerts)) {
        setAlerts(json.alerts);
      } else {
        await fetchAlerts();
      }
      if (json.storageMode === "mongodb" || json.storageMode === "memory") {
        setStorageMode(json.storageMode);
      }
      setSelectedAlertId(null);
      setActiveDispatch(null);
      setFocusCoord(null);
      handleSelectPreset("overview");
      showNotice(`Demo reset (${json.seededCount ?? 6} alerts seeded)`);
    } catch {
      showNotice("Reset failed — network error");
    } finally {
      setResetting(false);
    }
  }, [resetting, fetchAlerts, handleSelectPreset, showNotice]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Floating matte navbar — logo, camera pills, icon cluster */}
      <header className="z-30 grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 bg-[var(--bg-canvas)]/90 px-3 shadow-[inset_0_-1px_0_var(--hairline)] backdrop-blur-sm">
        {/* Left: logo mark + quiet wordmark */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => handleSelectPreset("overview")}
            aria-label="AquaGrid — back to overview"
            title="Overview"
            className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-primary)] min-[480px]:flex transition-colors hover:bg-[var(--bg-surface)]"
          >
            {/* Geometric wave-grid mark: two river bends over a dot grid */}
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M3 9c2.5-2.6 5-2.6 7.5 0s5 2.6 7.5 0 2.2-1.9 3-1.6"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
              <path
                d="M3 14.5c2.5-2.6 5-2.6 7.5 0s5 2.6 7.5 0 2.2-1.9 3-1.6"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                opacity="0.45"
              />
              <circle cx="6" cy="19.4" r="1.15" fill="currentColor" opacity="0.75" />
              <circle cx="12" cy="19.4" r="1.15" fill="currentColor" opacity="0.75" />
              <circle cx="18" cy="19.4" r="1.15" fill="currentColor" opacity="0.75" />
            </svg>
          </button>
          <span className="hidden text-sm font-medium tracking-tight text-[var(--text-primary)] min-[480px]:block">
            AquaGrid
          </span>
        </div>

        {/* Center: spaced camera pills, solid active tab */}
        <nav aria-label="Camera presets" className="flex items-center gap-1.5">
          {CAMERA_OPTIONS.map((opt) => {
            const active = cameraPreset === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectPreset(opt.id)}
                aria-pressed={active}
                className={`rounded-xl px-2 py-2 text-[11px] font-medium transition-colors sm:px-4 sm:text-[13px] ${
                  active
                    ? "bg-[var(--accent-solid)] text-[var(--accent-solid-ink)]"
                    : "bg-[var(--bg-elevated)]/85 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </nav>

        {/* Right: minimal icon-only squares */}
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            aria-label="Open citizen QR SOS link"
            title="QR SOS"
            className="hidden h-10 w-10 sm:flex items-center justify-center rounded-xl bg-[var(--bg-elevated)]/85 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <QrCode className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => setScannerOpen((v) => !v)}
            aria-label="Toggle Aerial AI Scanner"
            aria-pressed={scannerOpen}
            title="Aerial AI"
            className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
              scannerOpen
                ? "bg-[var(--accent-solid)] text-[var(--accent-solid-ink)]"
                : "bg-[var(--bg-elevated)]/85 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            }`}
          >
            <ScanEye className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={handleResetDemo}
            disabled={resetting}
            aria-label="Reset demo data"
            title="Reset Demo"
            className="hidden h-10 w-10 sm:flex items-center justify-center rounded-xl bg-[var(--bg-elevated)]/85 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <RotateCcw
              className={`h-[18px] w-[18px] ${resetting ? "animate-spin" : ""}`}
              strokeWidth={1.75}
            />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={theme === "dark" ? "Light theme" : "Dark theme"}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-elevated)]/85 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Contrast className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>
      </header>

      {/* Main full-bleed map area */}
      <main className="relative flex-1 min-h-0 overflow-hidden">
        <CommandMap
          alerts={alerts}
          floodLevelM={floodLevelM}
          cameraPreset={cameraPreset}
          cameraPresetSeq={cameraPresetSeq}
          focusCoord={focusCoord}
          selectedAlertId={selectedAlertId}
          onSelectAlert={handleSelectAlert}
          activeDispatch={activeDispatch}
          facilities={facilities}
          legendOffsetPx={railOpen ? 304 : 12}
          legendHidden={Boolean(selectedAlert && !scannerOpen)}
        />

        {/* Quiet floating status HUD — live counts relocated from the navbar */}
        <div
          className={`absolute top-3 left-3 z-20 flex max-w-[calc(100vw-24px)] flex-wrap items-start gap-2 transition-all duration-200 ${
            railOpen ? "md:left-[324px]" : "md:left-4"
          }`}
        >
        <div
          className="pointer-events-none flex items-center gap-3.5 rounded-full bg-[var(--bg-surface)]/92 px-4 py-2 text-[12px] text-[var(--text-secondary)] shadow-[inset_0_0_0_1px_var(--hairline)] backdrop-blur-sm"
          aria-label="Live status"
        >
          <span className="flex items-center gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                storageMode === "mongodb"
                  ? "bg-[#3DD68C]"
                  : storageMode === "memory"
                    ? "bg-[#F59E0B]"
                    : "bg-[var(--text-muted)]"
              }`}
            />
            {storageMode === "mongodb"
              ? "MongoDB"
              : storageMode === "memory"
                ? "Memory"
                : "Syncing"}
          </span>
          <span className="flex items-center gap-1.5 tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-[#EF5350]" />
            <span className="font-semibold text-[var(--text-primary)]">{counts.critical}</span>
            Crit
          </span>
          <span className="flex items-center gap-1.5 tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
            <span className="font-semibold text-[var(--text-primary)]">{counts.open}</span>
            Open
          </span>
          <span className="flex items-center gap-1.5 tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-[#3DD68C]" />
            <span className="font-semibold text-[var(--text-primary)]">{counts.rescued}</span>
            Rescued
          </span>
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setFacilitiesOpen((v) => !v)}
            aria-expanded={facilitiesOpen}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface)]/92 px-3.5 py-2 text-[12px] text-[var(--text-secondary)] shadow-[inset_0_0_0_1px_var(--hairline)] backdrop-blur-sm transition-colors hover:text-[var(--text-primary)]"
          >
            <Building2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            Fleet &amp; Shelters
          </button>
          {facilitiesOpen && (
            <div className="absolute left-0 top-[calc(100%+8px)] z-30">
              <FacilitiesPopover
                facilities={facilities}
                onPatch={(patch) => void patchFacility(patch)}
                onClose={() => setFacilitiesOpen(false)}
              />
            </div>
          )}
        </div>
        </div>

        {/* Collapsible slim left rail (w-[292px]) */}
        <aside
          className={`absolute top-0 left-0 z-20 flex h-full transition-transform duration-200 ${
            railOpen ? "translate-x-0" : "-translate-x-[292px]"
          }`}
        >
          <div className="flex h-full w-[292px] flex-col bg-[var(--bg-surface)]/92 shadow-[inset_-1px_0_0_var(--hairline)] backdrop-blur-sm">
            {/* River Discharge Chart */}
            <div className="shrink-0 shadow-[inset_0_-1px_0_var(--hairline)]">
              <RiverChart
                data={floodData}
                loading={floodLoading}
                error={floodError}
              />
            </div>

            {/* Live Dispatch Queue (Phase 3) */}
            <DispatchPanel
              alerts={alerts}
              selectedAlertId={selectedAlertId}
              activeDispatch={activeDispatch}
              onSelectAlert={handleSelectAlert}
            />
          </div>

          {/* Collapse/Expand Handle */}
          <button
            type="button"
            onClick={() => setRailOpen((v) => !v)}
            aria-label={railOpen ? "Collapse side panel" : "Expand side panel"}
            className="mt-3 flex h-7 w-5 items-center justify-center rounded-r-xl bg-[var(--bg-surface)]/92 text-[var(--text-muted)] shadow-[inset_0_0_0_1px_var(--hairline)] backdrop-blur-sm transition-colors hover:text-[var(--text-primary)]"
          >
            {railOpen ? (
              <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
          </button>
        </aside>

        {/* Compact floating right Alert Inspector + Active Dispatch Telemetry Card */}
        {selectedAlert && !scannerOpen && (
          <DispatchDetailCard
            key={selectedAlert._id}
            alert={selectedAlert}
            activeDispatch={activeDispatch}
            facilities={facilities}
            preferredMode={preferredMode}
            onChangeMode={setPreferredMode}
            onDispatch={handleDispatch}
            onMarkRescued={handleMarkRescued}
            onDelete={handleDeleteAlert}
            onClose={() => setSelectedAlertId(null)}
            onJumpToActiveDispatch={handleJumpToAlertId}
            dispatching={dispatching}
            mutating={mutatingAlertId === selectedAlert._id}
          />
        )}

        {/* Phase 5 Aerial AI Drone / Photo Scanner Drawer */}
        <AerialScanner
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onPinned={handleAerialPinned}
        />

        {/* Subtle inline status toast (no alert()/confirm()) */}
        {notice && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-30 -translate-x-1/2 rounded-full bg-[var(--bg-surface)]/94 px-4 py-2 text-[12px] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--hairline)] backdrop-blur-sm">
            {notice}
          </div>
        )}

        {/* Compact floating bottom Flood Water Level Slider bar */}
        <div
          className={`pointer-events-none absolute bottom-3 z-10 flex flex-col gap-1.5 transition-all duration-200 ${
            selectedAlert && !scannerOpen ? "items-end" : "items-center"
          } left-3 right-3 ${
            railOpen ? "md:left-[308px]" : "md:left-4"
          } ${selectedAlert && !scannerOpen ? "md:right-[340px]" : "md:right-4"}`}
        >
          {waterChangedForDispatch && activeDispatch && (
            <button
              type="button"
              onClick={() => void handleDispatch(activeDispatch.alertId)}
              disabled={dispatching}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B]/15 px-3.5 py-1.5 text-[12px] font-medium text-[#F59E0B] backdrop-blur-sm transition-colors hover:bg-[#F59E0B]/25 disabled:opacity-60"
            >
              <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span>Water changed — Recalculate Dispatch</span>
              <RefreshCw
                className={`h-3 w-3 shrink-0 ${dispatching ? "animate-spin" : ""}`}
                strokeWidth={1.75}
              />
            </button>
          )}

          <div
            className="pointer-events-auto flex w-full max-w-[520px] items-center gap-3.5 rounded-2xl bg-[var(--bg-surface)]/92 px-4 py-3 shadow-[inset_0_0_0_1px_var(--hairline)] backdrop-blur-sm transition-all duration-300 ease-out"
          >
            <div className="flex shrink-0 items-center gap-2">
              <Droplets className="h-[18px] w-[18px] text-[#38BDF8]" strokeWidth={1.75} />
              <span className="hidden text-[13px] font-medium text-[var(--text-secondary)] min-[480px]:block">
                Flood level
              </span>
            </div>

            <div className="min-w-[140px] flex-1">
              {/* Intensity ticks, 0.0m to 3.5m */}
              <div className="mb-1.5 flex h-3 items-end gap-[2px]" aria-hidden="true">
                {Array.from({ length: 36 }, (_, i) => {
                  const tickM = i / 10;
                  const filled = tickM <= floodLevelM;
                  const color =
                    tickM >= 2.1
                      ? "#EF5350"
                      : tickM >= 1.3
                        ? "#F59E0B"
                        : tickM >= 0.7
                          ? "#38BDF8"
                          : "#3DD68C";
                  return (
                    <span
                      key={i}
                      className="flex-1 rounded-full"
                      style={{
                        height: `${5 + Math.round((i / 35) * 7)}px`,
                        backgroundColor: filled ? color : "var(--bg-elevated)",
                        opacity: filled ? 0.9 : 1,
                      }}
                    />
                  );
                })}
              </div>
              <input
                type="range"
                min={0}
                max={3.5}
                step={0.1}
                value={floodLevelM}
                onChange={(e) => setFloodLevelM(parseFloat(e.target.value))}
                aria-label="Flood water level in meters"
                className="flood-slider w-full"
                style={{
                  background: `linear-gradient(to right, #38BDF8 0%, #38BDF8 ${sliderPct}%, var(--bg-elevated) ${sliderPct}%, var(--bg-elevated) 100%)`,
                }}
              />
              <div className="mt-1 flex justify-between text-[10px] tabular-nums text-[var(--text-muted)]">
                <span>0m</span>
                <span>1m</span>
                <span>2m</span>
                <span>3m</span>
                <span>3.5m</span>
              </div>
            </div>

            <span className="w-11 shrink-0 text-right text-base sm:w-14 sm:text-lg font-medium tabular-nums text-[var(--text-primary)]">
              {floodLevelM.toFixed(1)}m
            </span>

            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium ${stageBadge.classes}`}
            >
              {stageBadge.label}
            </span>
          </div>
        </div>
      </main>

      <QrModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </div>
  );
}
