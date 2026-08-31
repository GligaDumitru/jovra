// i18n rollout — top 5 most-spoken world languages (by total speakers) plus
// Romanian, added explicitly at the user's request. English is the source
// locale (messages/en.json is the catalog every other file is translated
// from) and the default when no cookie is set.
export const SUPPORTED_LOCALES = ["en", "zh", "hi", "es", "fr", "ro"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  zh: "中文",
  hi: "हिन्दी",
  es: "Español",
  fr: "Français",
  ro: "Română",
};

export const LOCALE_FLAGS: Record<Locale, string> = {
  en: "🇺🇸",
  zh: "🇨🇳",
  hi: "🇮🇳",
  es: "🇪🇸",
  fr: "🇫🇷",
  ro: "🇷🇴",
};

export function isSupportedLocale(value: string | undefined): value is Locale {
  return !!value && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}
