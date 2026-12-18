"use client";
import { useT } from "@/i18n/client";

/**
 * Shown the moment a menu item is clicked, while the next page loads on the server.
 * Without it the old page stayed on screen for a few seconds and clicks looked ignored.
 */
export default function Loading() {
  const t = useT();
  const bar = "rounded-md bg-neutral-200/80";
  return (
    <div role="status" aria-live="polite" aria-busy="true" data-testid="page-loading" className="animate-pulse space-y-6">
      <span className="sr-only">{t("common.loading")}</span>
      <div className="space-y-2">
        <div className={`${bar} h-7 w-56 max-w-full`} />
        <div className={`${bar} h-4 w-80 max-w-full`} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-xl border border-neutral-200 bg-white p-4">
            <div className={`${bar} h-4 w-24`} />
            <div className={`${bar} mt-3 h-7 w-32`} />
          </div>
        ))}
      </div>
      <div className="rounded-xl border border-neutral-200 bg-white p-5 sm:p-6">
        <div className={`${bar} h-5 w-40`} />
        <div className="mt-5 space-y-3">
          {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className={`${bar} h-9 w-full`} />)}
        </div>
      </div>
    </div>
  );
}
