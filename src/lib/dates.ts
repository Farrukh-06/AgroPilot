/**
 * Calendar dates in the organization's time zone (default Asia/Baku, UTC+4).
 * `new Date().toISOString()` gives the UTC date, which is "yesterday" in Baku until 04:00.
 */
export const DEFAULT_TZ = "Asia/Baku";

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
    } catch {
      f = new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
    }
    fmtCache.set(tz, f);
  }
  return f;
}

/** Today's date (YYYY-MM-DD) in the given time zone. */
export function today(tz: string = DEFAULT_TZ): string {
  return fmt(tz).format(new Date());
}

/** Adds whole days to a YYYY-MM-DD date. */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The date `days` from today (negative for the past) in the given time zone. */
export function dayOffset(days: number, tz: string = DEFAULT_TZ): string {
  return addDays(today(tz), days);
}

/** Current calendar year in the given time zone. */
export function thisYear(tz: string = DEFAULT_TZ): number {
  return Number(today(tz).slice(0, 4));
}

/** First day of the month `offset` months from the current month (YYYY-MM-01). */
export function monthStart(offset = 0, tz: string = DEFAULT_TZ): string {
  const [y, m] = today(tz).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + offset, 1)).toISOString().slice(0, 10);
}
