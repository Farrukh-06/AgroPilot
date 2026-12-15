import { makeT, type Locale } from "./index";

export const LOCALE_COOKIE = "locale";

export async function getLocale(): Promise<Locale> {
  return "az";
}

export async function getT() {
  const locale = await getLocale();
  return { locale, t: makeT(locale) };
}
