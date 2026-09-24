// i18n rollout — English (the source locale; messages/en.json is the
// catalog every other file is translated from, and the default when no
// cookie is set), Spanish, French, and Romanian (added explicitly at the
// user's request). Chinese and Hindi were part of the original top-5-
// world-languages rollout and were deliberately dropped later (direct
// user request), messages/zh.json and messages/hi.json removed with them.
export const SUPPORTED_LOCALES = ["en", "es", "fr", "ro"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "English",
  es: "Español",
  fr: "Français",
  ro: "Română",
};

export const LOCALE_FLAGS: Record<Locale, string> = {
  en: "🇺🇸",
  es: "🇪🇸",
  fr: "🇫🇷",
  ro: "🇷🇴",
};

export function isSupportedLocale(value: string | undefined): value is Locale {
  return !!value && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}
