import en from "../../../messages/en.json";

// The one translation mock the server action tests share (spec 0011,
// AC-9): `getTranslations(namespace)` resolves to a translator over the
// real English catalog, with `{placeholders}` filled in. A test asserting
// English text keeps working when a literal moves into messages/en.json,
// and a missing key fails loudly instead of echoing its name.
//
//   vi.mock("next-intl/server", () => ({ getTranslations: vi.fn(enTranslations) }));

type Catalog = Record<string, unknown>;

// `{name}` and `{name, number}` take the raw value (no locale formatting),
// so a test can assert `${HTML_FIELD_MAX}` as it always has.
function fill(text: string, values?: Record<string, unknown>): string {
  return text.replace(/\{(\w+)(?:,\s*number)?\}/g, (match, name: string) =>
    values && name in values ? String(values[name]) : match,
  );
}

export async function enTranslations(namespace?: string) {
  const scope = (namespace ? (en as Catalog)[namespace] : en) as Catalog | undefined;
  if (!scope) {
    throw new Error(`No "${namespace}" namespace in messages/en.json`);
  }
  return (key: string, values?: Record<string, unknown>) => {
    const text = key.split(".").reduce<unknown>((node, part) => (node as Catalog)?.[part], scope);
    if (typeof text !== "string") {
      throw new Error(`No "${namespace ? `${namespace}.` : ""}${key}" in messages/en.json`);
    }
    return fill(text, values);
  };
}
