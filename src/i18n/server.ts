import { cookies, headers } from "next/headers";
import { isLocale, localeFromAcceptLanguage, makeT, type Locale } from "./index";

export const LOCALE_COOKIE = "locale";

export async function getLocale(): Promise<Locale> {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(c)) return c;
  return localeFromAcceptLanguage((await headers()).get("accept-language"));
}

export async function getT() {
  const locale = await getLocale();
  return { locale, t: makeT(locale) };
}
