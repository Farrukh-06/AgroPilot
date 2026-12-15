import { en, type Dict } from "./en";
import { az } from "./az";
import { ru } from "./ru";

export const LOCALES = ["az"] as const;
export type Locale = "en" | "az" | "ru";
export type MessageKey = keyof Dict;

export const DICTIONARIES: Record<Locale, Dict> = { en, az, ru };
export const INTL_LOCALE: Record<Locale, string> = { en: "en-US", az: "az-AZ", ru: "ru-RU" };

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && ["en", "az", "ru"].includes(v);
}

/** This preview is intentionally Azerbaijani-only. */
export function localeFromAcceptLanguage(_header: string | null): Locale {
  return "az";
}

export type TFunction = (key: MessageKey | (string & {}), params?: Record<string, string | number>) => string;

export function makeT(locale: Locale): TFunction {
  const dict = DICTIONARIES[locale] as Record<string, string>;
  return (key, params) => {
    let s = dict[key] ?? key;
    if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}

export function formatMoney(n: number, locale: Locale, currency: string) {
  try {
    return new Intl.NumberFormat(INTL_LOCALE[locale], { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
}
export function formatNumber(n: number, locale: Locale, digits = 3) {
  return new Intl.NumberFormat(INTL_LOCALE[locale], { maximumFractionDigits: digits }).format(n);
}
export function formatDate(d: string | Date, locale: Locale) {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { year: "numeric", month: "short", day: "numeric" }).format(
    typeof d === "string" ? new Date(d + (d.length === 10 ? "T00:00:00" : "")) : d,
  );
}
