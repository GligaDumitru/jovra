"use server";

import { cookies } from "next/headers";
import { z } from "zod";

import { SUPPORTED_LOCALES } from "@/i18n/locales";
import { LOCALE_COOKIE } from "@/i18n/request";

// One year — a locale preference should be remembered indefinitely. No
// redirect: the caller does a client-side router.refresh() instead, so a
// mid-builder locale change doesn't lose the user's place.
const localeSchema = z.enum(SUPPORTED_LOCALES);

export async function setLocaleAction(locale: string) {
  const parsed = localeSchema.safeParse(locale);
  if (!parsed.success) {
    return;
  }
  const store = await cookies();
  store.set(LOCALE_COOKIE, parsed.data, { maxAge: 60 * 60 * 24 * 365, path: "/" });
}
