import "server-only";

import { getTranslations } from "next-intl/server";

import { SUPPORTED_LOCALES, type Locale } from "@/i18n/locales";

import type { DocumentMessages, DocumentText } from "./document-text";

// An explicit locale never reads the locale cookie (src/i18n/request.ts),
// so this is safe for a print page, a share page or a cached read.
export async function getDocumentText(language: Locale): Promise<DocumentText> {
  const t = await getTranslations({ locale: language });
  return { language, messages: t.raw("ResumeDocument") as DocumentMessages };
}

// The builder and the dashboard switch language without a round trip, so
// they get all four bundles (about 30 short strings each).
export async function getAllDocumentMessages(): Promise<Record<Locale, DocumentMessages>> {
  const texts = await Promise.all(SUPPORTED_LOCALES.map(getDocumentText));
  return Object.fromEntries(texts.map((text) => [text.language, text.messages])) as Record<
    Locale,
    DocumentMessages
  >;
}
