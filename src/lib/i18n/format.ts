// Translated strings are resolved server-side (getTranslations) and passed
// into client components as plain prop objects — simpler than wiring
// NextIntlClientProvider through every form, and this app's translated
// surface (chrome/copy, not deep runtime UI) doesn't need the full
// client-side ICU machinery. The couple of messages with a runtime value
// (an email address, a countdown) use this same {placeholder} convention as
// messages/*.json; this just does the substitution once the value is known
// client-side.
export function formatMessage(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    key in values ? String(values[key]) : match,
  );
}
