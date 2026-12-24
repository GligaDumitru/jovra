import type { Locale } from "@/i18n/locales";
import type { DocumentMessages, DocumentText } from "@/lib/resume/document-text";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import fr from "../../../messages/fr.json";
import ro from "../../../messages/ro.json";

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

// Spec 0013: the English catalog as <UiTextProvider> value, for a test that
// mounts the provider itself. vitest.setup.ts already falls back to it when
// no provider is mounted, so most component tests need nothing.
export const enUiText = { locale: "en", messages: en as never };

// Spec 0013, AC-7: the real `ResumeDocument` text for a language, as the
// server loads it, for tests of the preview, DOCX and date helpers.
export const allDocumentMessages: Record<Locale, DocumentMessages> = {
  en: en.ResumeDocument,
  es: es.ResumeDocument,
  fr: fr.ResumeDocument,
  ro: ro.ResumeDocument,
};

export function documentText(language: Locale = "en"): DocumentText {
  return { language, messages: allDocumentMessages[language] };
}
