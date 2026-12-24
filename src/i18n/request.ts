import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";

import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/i18n/locales";

export const LOCALE_COOKIE = "locale";

async function cookieLocale(): Promise<Locale> {
  const store = await cookies();
  const cookieValue = store.get(LOCALE_COOKIE)?.value;
  return isSupportedLocale(cookieValue) ? cookieValue : DEFAULT_LOCALE;
}

// An explicit `getTranslations({ locale })` wins over the cookie and never
// reads it, so a resume document prints in its own language whatever the
// reader's UI (spec 0013, AC-7), and a cached read or `after()` can load
// text without request cookies.
export default getRequestConfig(async ({ locale: explicit }) => {
  const locale = isSupportedLocale(explicit) ? explicit : await cookieLocale();

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
