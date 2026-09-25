// Translated strings are resolved server-side and passed into client
// components as plain props — simpler than wiring NextIntlClientProvider
// through every form. Messages with a runtime value (an email, a
// countdown) use the same {placeholder} convention as messages/*.json;
// this does the substitution once the value is known client-side.
export function formatMessage(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    key in values ? String(values[key]) : match,
  );
}
