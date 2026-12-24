import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/i18n/locales";

import type en from "../../../messages/en.json";

// Spec 0013, AC-7: the text the app itself prints inside a resume or cover
// letter (headings, labels, fallbacks, "Present"), in the resume's own
// `documentLanguage`, not the reader's UI language. Shared by the preview
// (browser and print page), the share page and the DOCX, so it is plain
// data: the server loads it (document-messages.ts) and passes it down.
export type DocumentMessages = (typeof en)["ResumeDocument"];

export type DocumentText = { language: Locale; messages: DocumentMessages };

// Every read goes through this: a row from before the field, or any
// unknown value, prints in English (AC-4).
export function normalizeDocumentLanguage(value: unknown): Locale {
  return typeof value === "string" && isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}
