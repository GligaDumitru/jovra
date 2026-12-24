"use client";

import { useContext, useMemo, type ReactNode } from "react";

import {
  normalizeDocumentLanguage,
  type DocumentMessages,
  type DocumentText,
} from "@/lib/resume/document-text";

import { formatMessage, formatPlural } from "./format";
import { UiTextContext, type Catalog, type UiTextValue } from "./ui-text-store";

export type { UiTextValue };

// Spec 0013, client text delivery: the raw catalog text a page needs, held in
// one small context so a client component deep in the builder reads its own
// strings instead of taking them as props. No next-intl client code ships
// (spec 0006 measured that cost), so `{name}` values go through formatMessage
// and `{n, plural, ...}` through formatPlural.

export function UiTextProvider({ value, children }: { value: UiTextValue; children: ReactNode }) {
  return <UiTextContext.Provider value={value}>{children}</UiTextContext.Provider>;
}

export type UiText = {
  (key: string, values?: Record<string, string | number>): string;
  plural(key: string, name: string, count: number): string;
  locale: string;
};

function lookup(messages: Catalog, path: string): string {
  const text = path
    .split(".")
    .reduce<string | Catalog | undefined>(
      (node, part) => (typeof node === "object" ? node[part] : undefined),
      messages,
    );
  if (typeof text !== "string") {
    throw new Error(`Missing UI text "${path}": load its namespace with getUiText()`);
  }
  return text;
}

export function makeUiText({ locale, messages }: UiTextValue, namespace: string): UiText {
  const read = (key: string) => lookup(messages, `${namespace}.${key}`);
  const t = ((key: string, values?: Record<string, string | number>) =>
    values ? formatMessage(read(key), values) : read(key)) as UiText;
  t.plural = (key, name, count) => formatPlural(read(key), locale, name, count);
  t.locale = locale;
  return t;
}

// `useUiText("Builder.employment")("title")` reads `Builder.employment.title`.
export function useUiText(namespace: string): UiText {
  const value = useContext(UiTextContext);
  if (!value) {
    throw new Error("useUiText needs a <UiTextProvider> above it");
  }
  return useMemo(() => makeUiText(value, namespace), [value, namespace]);
}

// A sample preview with no resume row (template picker, onboarding) prints
// in the reader's UI language (spec 0013, AC-7). Its page loads the
// "ResumeDocument" namespace with getUiText.
function sampleDocumentText({ locale, messages }: UiTextValue): DocumentText {
  const document = messages.ResumeDocument;
  if (typeof document !== "object") {
    throw new Error('Missing UI text "ResumeDocument": load its namespace with getUiText()');
  }
  return {
    language: normalizeDocumentLanguage(locale),
    messages: document as unknown as DocumentMessages,
  };
}

export function useSampleDocumentText(): DocumentText {
  const value = useContext(UiTextContext);
  if (!value) {
    throw new Error("useSampleDocumentText needs a <UiTextProvider> above it");
  }
  return useMemo(() => sampleDocumentText(value), [value]);
}
