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

// One ICU plural, `{name, plural, one {…} few {…} other {…}}`, in the same
// catalog syntax next-intl reads on the server, with `#` as the count.
// Exact matches (`=0`) win, then the locale's category from Intl.PluralRules,
// then `other`. Text around the plural is kept. Small on purpose: next-intl's
// own client formatter ships a full ICU parser to the browser (spec 0006,
// AC-9 needs just this one message).
export function formatPlural(template: string, locale: string, name: string, count: number) {
  const head = `{${name}, plural,`;
  const start = template.indexOf(head);
  if (start === -1) {
    return template;
  }

  const options = new Map<string, string>();
  let i = start + head.length;
  while (i < template.length) {
    while (template[i] === " ") {
      i++;
    }
    if (template[i] === "}") {
      break;
    }
    const open = template.indexOf("{", i);
    if (open === -1) {
      return template;
    }
    const key = template.slice(i, open).trim();
    let depth = 1;
    let close = open + 1;
    while (close < template.length && depth > 0) {
      if (template[close] === "{") depth++;
      if (template[close] === "}") depth--;
      close++;
    }
    if (depth > 0) {
      return template;
    }
    options.set(key, template.slice(open + 1, close - 1));
    i = close;
  }
  if (i >= template.length) {
    return template;
  }

  const chosen =
    options.get(`=${count}`) ??
    options.get(new Intl.PluralRules(locale).select(count)) ??
    options.get("other") ??
    "";
  const text = chosen.replace(/#/g, new Intl.NumberFormat(locale).format(count));
  return template.slice(0, start) + text + template.slice(i + 1);
}
