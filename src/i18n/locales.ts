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

// Flag plus language name — the single spelling shared by the language
// switcher's closed trigger, its open options, and the lightweight
// placeholder that stands in before the real Select is loaded. Those three
// used to disagree (the trigger showed a bare flag while the options showed
// flag + name), which is the drift this exists to prevent.
//
// Names are deliberately endonyms ("Español", not "Spanish"): someone
// looking for their own language recognises it written their way, whatever
// the UI language currently is.
//
// Falls back to DEFAULT_LOCALE rather than rendering an empty control if the
// cookie holds something unsupported.
export function localeDisplayName(value: string | undefined): string {
  const locale = isSupportedLocale(value) ? value : DEFAULT_LOCALE;
  return `${LOCALE_FLAGS[locale]} ${LOCALE_LABELS[locale]}`;
}
