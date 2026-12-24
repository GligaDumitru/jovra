import "server-only";

import { getLocale } from "next-intl/server";

import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/i18n/locales";

// The reader's UI locale (the `locale` cookie, through src/i18n/request.ts)
// as a `Locale`. Actions and pages read it and pass it to a service, which
// never reads the cookie itself (spec 0013).
export async function getUiLocale(): Promise<Locale> {
  const locale = await getLocale();
  return isSupportedLocale(locale) ? locale : DEFAULT_LOCALE;
}
