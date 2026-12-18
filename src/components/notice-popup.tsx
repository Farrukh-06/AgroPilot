"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { markNoticeRead } from "@/app/notice-actions";
import type { Notice } from "@/lib/notices";

const STYLE = {
  payment: { label: "Ödəniş", chip: "bg-amber-100 text-amber-900", icon: "₼", ring: "border-amber-200" },
  warning: { label: "Xəbərdarlıq", chip: "bg-red-100 text-red-800", icon: "!", ring: "border-red-200" },
  info: { label: "Məlumat", chip: "bg-sky-100 text-sky-900", icon: "i", ring: "border-sky-200" },
} as const;

/** Unread notices from AgroPilot, one at a time, until the user presses "Oxudum". */
export function NoticePopup({ notices, payHref }: { notices: Notice[]; payHref: string }) {
  const [queue, setQueue] = useState(() => notices.filter((n) => !n.read));
  const [pending, start] = useTransition();
  const dlg = useRef<HTMLDialogElement>(null);
  const n = queue[0];

  useEffect(() => {
    if (n && !dlg.current?.open) dlg.current?.showModal();
    if (!n && dlg.current?.open) dlg.current.close();
  }, [n]);

  if (!n) return null;
  const s = STYLE[n.kind];
  const done = () => start(async () => {
    await markNoticeRead(n.id);
    setQueue((q) => q.slice(1));
  });

  return (
    <dialog ref={dlg} data-testid="notice-popup" onCancel={(e) => e.preventDefault()}
      className={`m-auto w-[min(92vw,30rem)] rounded-2xl border ${s.ring} p-0 shadow-2xl backdrop:bg-black/50`}>
      <div className="p-6">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-lg font-bold ${s.chip}`}>{s.icon}</span>
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">AgroPilot · {s.label}</p>
            <h2 className="text-lg font-semibold leading-snug text-neutral-900">{n.title}</h2>
          </div>
        </div>
        <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-neutral-700">{n.body}</p>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          {queue.length > 1 && <span className="mr-auto text-xs text-neutral-500">Daha {queue.length - 1} bildiriş</span>}
          {n.kind === "payment" && (
            <a href={payHref} onClick={done} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">Necə ödəmək olar</a>
          )}
          <button type="button" onClick={done} disabled={pending} data-testid="notice-ok" autoFocus
            className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60">
            {pending ? "Gözləyin…" : "Oxudum"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
