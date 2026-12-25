"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  QrCode,
  X,
} from "lucide-react";

interface QrModalProps {
  open: boolean;
  onClose: () => void;
}

export default function QrModal({ open, onClose }: QrModalProps) {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setUrl(`${window.location.origin}/sos`);
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const trimmedUrl = url.trim();
  const isLocalhost = /localhost|127\.0\.0\.1/i.test(trimmedUrl);
  const qrValue = trimmedUrl || "/sos";

  const handleCopy = async () => {
    if (!trimmedUrl) return;
    try {
      await navigator.clipboard.writeText(trimmedUrl);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-sos-modal-title"
        className="w-full max-w-[360px] rounded-3xl border border-[var(--hairline)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-primary)]">
              <QrCode className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <div>
              <h2
                id="qr-sos-modal-title"
                className="text-[15px] font-medium leading-tight tracking-tight text-[var(--text-primary)]"
              >
                QR Citizen SOS
              </h2>
              <p className="mt-0.5 text-[12px] leading-tight text-[var(--text-secondary)]">
                Scan to open emergency intake
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR SOS modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Matte stage; the QR itself stays on a pure white card in both
            themes so phone cameras always get full contrast. */}
        <div className="mt-5 flex justify-center rounded-2xl bg-[var(--bg-elevated)]/65 py-6">
          <div className="inline-flex rounded-2xl bg-white p-3.5 shadow-sm">
            <QRCodeSVG
              value={qrValue}
              size={196}
              level="M"
              marginSize={4}
              fgColor="#000000"
              bgColor="#FFFFFF"
            />
          </div>
        </div>

        <div className="mt-5 space-y-2">
          <label
            htmlFor="qr-sos-url-input"
            className="block text-[12px] text-[var(--text-secondary)]"
          >
            Target URL
          </label>
          <input
            id="qr-sos-url-input"
            type="text"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://your-host/sos"
            spellCheck={false}
            className="w-full rounded-xl bg-[var(--bg-elevated)] px-3.5 py-2.5 font-mono text-[12px] tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-solid)]/35"
          />
          {isLocalhost && (
            <div className="flex items-start gap-2 rounded-xl bg-[#F59E0B]/10 px-3 py-2.5 text-[11.5px] leading-snug text-[#F59E0B]">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                strokeWidth={1.75}
              />
              <span>
                Using <span className="font-mono">localhost</span> /{" "}
                <span className="font-mono">127.0.0.1</span>. Swap in your LAN
                IP or deployed HTTPS URL for phone scanning.
              </span>
            </div>
          )}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopy}
            disabled={!trimmedUrl}
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-solid)] text-[13px] font-medium text-[var(--accent-solid-ink)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4" strokeWidth={1.75} />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" strokeWidth={1.75} />
                <span>Copy URL</span>
              </>
            )}
          </button>

          <a
            href={qrValue}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[var(--bg-elevated)] text-[13px] font-medium text-[var(--text-primary)] transition-opacity hover:opacity-90"
          >
            <span>Open /sos</span>
            <ExternalLink className="h-4 w-4" strokeWidth={1.75} />
          </a>
        </div>
      </div>
    </div>
  );
}
