"use client";
import { useEffect, useState } from "react";

/**
 * Sends a PDF through the phone's share sheet (WhatsApp, Telegram, e-mail…).
 * Rendered only where the browser can share files; elsewhere the plain "PDF" download link is enough.
 */
export function SharePdfButton({ href, fileName, text }: { href: string; fileName: string; text: string }) {
  const [canShare, setCanShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    try {
      const probe = new File([new Blob(["x"], { type: "application/pdf" })], "x.pdf", { type: "application/pdf" });
      setCanShare(typeof navigator.share === "function" && !!navigator.canShare?.({ files: [probe] }));
    } catch {
      setCanShare(false);
    }
  }, []);

  async function share() {
    setBusy(true); setError("");
    try {
      const res = await fetch(href, { credentials: "same-origin" });
      if (!res.ok) throw new Error(String(res.status));
      const file = new File([await res.blob()], fileName, { type: "application/pdf" });
      await navigator.share({ files: [file], title: fileName, text });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("PDF hazırlamaq alınmadı, yenidən cəhd edin.");
    } finally {
      setBusy(false);
    }
  }

  if (!canShare) return null;
  return (
    <span className="inline-flex flex-col">
      <button type="button" onClick={share} disabled={busy}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-60">
        <svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
        </svg>
        {busy ? "Hazırlanır…" : "PDF-i göndər (WhatsApp…)"}
      </button>
      {error && <span role="alert" className="mt-1 text-xs text-red-700">{error}</span>}
    </span>
  );
}
