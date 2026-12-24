import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import type { Locale } from "@/i18n/locales";

import type { UiTextValue } from "./ui-text-context";

// Spec 0013: the raw text of the named top level namespaces, for
// <UiTextProvider>. Load only what the page's client components read. An
// explicit `locale` never reads the locale cookie, so the static shell can
// call it.
export async function getUiText(
  namespaces: readonly string[],
  explicit?: Locale,
): Promise<UiTextValue> {
  const [locale, t] = await Promise.all([
    explicit ?? getLocale(),
    getTranslations(explicit ? { locale: explicit } : undefined),
  ]);
  return {
    locale,
    messages: Object.fromEntries(namespaces.map((namespace) => [namespace, t.raw(namespace)])),
  };
}

// The shared text every page's chrome reads through useAppText
// (app-text.tsx): kept small, since it ships on every page.
const APP_TEXT_NAMESPACES = ["Common", "Errors", "Header"] as const;
export type AppTextNamespace = (typeof APP_TEXT_NAMESPACES)[number];

export function getAppText(explicit?: Locale): Promise<UiTextValue> {
  return getUiText(APP_TEXT_NAMESPACES, explicit);
}
