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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020617]/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-sos-modal-title"
        className="w-full max-w-sm border bg-[#0A111D]/95 p-5 text-[#F1F5F9] shadow-2xl"
        style={{ borderColor: "rgba(148,163,184,0.15)" }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center border border-[#22D3EE]/30 bg-[#22D3EE]/10 text-[#22D3EE]">
              <QrCode className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="qr-sos-modal-title"
                className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-[#F1F5F9]"
              >
                QR SOS Dispatch
              </h2>
              <p className="text-[11px] text-[#94A3B8]">
                Scan with a mobile device to open intake
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR SOS modal"
            className="flex h-7 w-7 items-center justify-center border border-[rgba(148,163,184,0.15)] text-[#94A3B8] transition-colors hover:border-[#22D3EE]/50 hover:text-[#F1F5F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex justify-center border border-[rgba(148,163,184,0.15)] bg-[#060B14] py-5">
          <div className="inline-flex rounded-lg bg-white p-3">
            <QRCodeSVG
              value={qrValue}
              size={200}
              level="M"
              marginSize={4}
            />
          </div>
        </div>

        <div className="mt-4 space-y-2">
          <label
            htmlFor="qr-sos-url-input"
            className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#94A3B8]"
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
            className="w-full border border-[rgba(148,163,184,0.15)] bg-[#050A12] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#F1F5F9] placeholder-[#94A3B8]/50 transition-colors focus:border-[#22D3EE] focus:outline-none"
          />
          {isLocalhost && (
            <div className="flex items-start gap-2 border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-2.5 py-2 text-[11px] leading-snug text-[#F59E0B]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Using <span className="font-mono">localhost</span> /{" "}
                <span className="font-mono">127.0.0.1</span>. Swap in your LAN
                IP or deployed HTTPS URL for phone scanning.
              </span>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleCopy}
            disabled={!trimmedUrl}
            className="flex items-center justify-center gap-1.5 border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-3 py-2 font-mono text-xs font-medium uppercase tracking-wider text-[#22D3EE] transition-colors hover:bg-[#22D3EE]/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy URL</span>
              </>
            )}
          </button>

          <a
            href={qrValue}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 border border-[rgba(148,163,184,0.2)] bg-[#0F172A]/80 px-3 py-2 font-mono text-xs font-medium uppercase tracking-wider text-[#F1F5F9] transition-colors hover:border-[#22D3EE]/50 hover:text-[#22D3EE]"
          >
            <span>Open /sos</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
