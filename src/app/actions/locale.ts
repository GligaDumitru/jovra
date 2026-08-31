"use server";

import { cookies } from "next/headers";

import { isSupportedLocale } from "@/i18n/locales";
import { LOCALE_COOKIE } from "@/i18n/request";

// One year — same "remember the choice indefinitely" lifetime a locale
// preference deserves; nothing in this app expires a session cookie's
// worth of state, so this shouldn't either. No redirect: the caller
// (LanguageSwitcher) does a client-side router.refresh() instead, so a
// mid-builder locale change doesn't lose the user's place.
export async function setLocaleAction(locale: string) {
  if (!isSupportedLocale(locale)) {
    return;
  }
  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, { maxAge: 60 * 60 * 24 * 365, path: "/" });
}
