import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import type { UiTextValue } from "./ui-text-context";

// Spec 0013: the raw text of the named top level namespaces, for
// <UiTextProvider>. Load only what the page's client components read.
export async function getUiText(namespaces: readonly string[]): Promise<UiTextValue> {
  const [locale, t] = await Promise.all([getLocale(), getTranslations()]);
  return {
    locale,
    messages: Object.fromEntries(namespaces.map((namespace) => [namespace, t.raw(namespace)])),
  };
}
