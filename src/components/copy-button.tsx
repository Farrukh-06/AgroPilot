"use client";
import { useState } from "react";

/** Copies text to the clipboard; falls back to selecting a prompt when the clipboard API is unavailable. */
export function CopyButton({ text, label = "Linki kopyala" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" data-testid="copy-link"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); } catch { window.prompt("Kopyalayın:", text); }
        setDone(true); setTimeout(() => setDone(false), 1500);
      }}
      className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
      {done ? "Kopyalandı ✓" : label}
    </button>
  );
}
