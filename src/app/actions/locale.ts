"use server";

import { cookies } from "next/headers";

import { isSupportedLocale } from "@/i18n/locales";
import { LOCALE_COOKIE } from "@/i18n/request";

// One year — a locale preference should be remembered indefinitely. No
// redirect: the caller does a client-side router.refresh() instead, so a
// mid-builder locale change doesn't lose the user's place.
export async function setLocaleAction(locale: string) {
  if (!isSupportedLocale(locale)) {
    return;
  }
  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, { maxAge: 60 * 60 * 24 * 365, path: "/" });
}
