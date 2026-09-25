import { getLocale, getTranslations } from "next-intl/server";

import { LanguageSwitcherMenu } from "@/components/language-switcher-menu";

// The aria-label is resolved here (server) rather than in the client menu
// below, so that client component doesn't need its own
// NextIntlClientProvider just for one string.
export async function LanguageSwitcher() {
  const [locale, t] = await Promise.all([getLocale(), getTranslations("Header")]);
  return <LanguageSwitcherMenu currentLocale={locale} ariaLabel={t("language")} />;
}
