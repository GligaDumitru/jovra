import { getLocale, getTranslations } from "next-intl/server";

import { LanguageSwitcherMenu } from "@/components/language-switcher-menu";

// Its own dynamic leaf (locale cookie read via getLocale) — mounted inside
// SiteHeader's own Suspense boundary alongside BuilderLabel/HeaderAuthSection,
// same "isolate the cookie read, not the whole header" reasoning as those.
// The aria-label is resolved here (server) rather than inside the client
// menu below, so that one client component doesn't need its own
// NextIntlClientProvider just for a single string.
export async function LanguageSwitcher() {
  const [locale, t] = await Promise.all([getLocale(), getTranslations("Header")]);
  return <LanguageSwitcherMenu currentLocale={locale} ariaLabel={t("language")} />;
}
