import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import fr from "../../../messages/fr.json";
import ro from "../../../messages/ro.json";

// Spec 0011, AC-9: every message the app can show in English exists in each
// other catalog, so a server error never falls back to a key name.

type Catalog = { [key: string]: string | Catalog };

function keys(catalog: Catalog, prefix = ""): string[] {
  return Object.entries(catalog).flatMap(([key, value]) =>
    typeof value === "string" ? [`${prefix}${key}`] : keys(value, `${prefix}${key}.`),
  );
}

// The `{name}` arguments a message uses; a translation must use the same.
function placeholders(text: string): string[] {
  return [...new Set(text.match(/\{(\w+)[,}]/g) ?? [])].sort();
}

function lookup(catalog: Catalog, key: string): string | undefined {
  const value = key
    .split(".")
    .reduce<string | Catalog | undefined>(
      (node, part) => (typeof node === "object" ? node[part] : undefined),
      catalog,
    );
  return typeof value === "string" ? value : undefined;
}

const english = keys(en);

// Spec 0013, AC-2: a translation is never a copy of the English text, unless
// the words really are the same in that language (a brand, a format name).
// Key it as `<locale>:<key path>` so a word shared by one language only
// stays an error in the others.
const SAME_AS_ENGLISH = new Set<string>([
  // Brand and format names, the same everywhere.
  ...[
    "Builder.links.types.linkedin",
    "ResumeDocument.linkTypes.linkedin",
    "Builder.links.url",
    "Templates.filters.ats",
    "Templates.filters.docx",
  ].flatMap((key) => ["es", "fr", "ro"].map((locale) => `${locale}:${key}`)),
  ...["Templates.names.numeral"].map((key) => `es:${key}`),
  // Spanish words spelled like the English ones (Formal, No).
  ...[
    "Builder.coverLetterPage.tones.formal",
    "Builder.coverLetterPage.templates.formal",
    "Account.no",
  ].map((key) => `es:${key}`),
  // French words spelled like the English ones (Description, Photo, Impact).
  ...[
    "Builder.form.description",
    "Builder.level.1",
    "Builder.level.5",
    "Builder.links.types.portfolio",
    "ResumeDocument.linkTypes.portfolio",
    "Builder.photo.label",
    "Builder.ai.impact",
    "Builder.ai.suggestions",
    "Builder.layout.format",
    "Templates.names.signal",
    "Templates.names.atelier",
    "Templates.names.milan",
    "Builder.coverLetterPage.tones.direct",
  ].map((key) => `fr:${key}`),
  // Romanian words spelled like the English ones (Link, Format, Expert).
  ...[
    "Builder.level.5",
    "Builder.links.numbered",
    "Builder.editor.link",
    "Builder.ai.impact",
    "Builder.recentlyDeleted.kinds.links",
    "Builder.layout.format",
    "Builder.customizeTabs.text",
    "Templates.names.modern",
    "Templates.names.numeral",
    "Templates.names.banner",
    "Templates.names.confetti",
    "Templates.names.atelier",
    "Builder.coverLetterPage.tones.direct",
    "Builder.coverLetterPage.tones.formal",
    "Builder.coverLetterPage.templates.formal",
    "Builder.coverLetterPage.templates.modern",
  ].map((key) => `ro:${key}`),
]);

describe.each([
  ["es", es],
  ["fr", fr],
  ["ro", ro],
] as const)("the %s catalog", (locale, catalog) => {
  it("has every key in messages/en.json", () => {
    expect(english.filter((key) => lookup(catalog, key) === undefined)).toEqual([]);
  });

  it("uses the same placeholders as English", () => {
    const mismatched = english.filter((key) => {
      const text = lookup(catalog, key);
      return (
        text !== undefined && placeholders(text).join() !== placeholders(lookup(en, key)!).join()
      );
    });
    expect(mismatched).toEqual([]);
  });

  it("translates every value instead of copying the English", () => {
    const copied = english.filter(
      (key) => lookup(catalog, key) === lookup(en, key) && !SAME_AS_ENGLISH.has(`${locale}:${key}`),
    );
    expect(copied).toEqual([]);
  });
});
