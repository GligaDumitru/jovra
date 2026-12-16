import { beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import fr from "../../../messages/fr.json";
import ro from "../../../messages/ro.json";

vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getTranslations: vi.fn(), getLocale: vi.fn() }));

import { getLocale, getTranslations } from "next-intl/server";

import { EXPORT_MESSAGE_KEYS } from "@/lib/i18n/export-message-keys";
import { getExportMessages } from "@/lib/i18n/export-messages";

const CATALOGS = { en, es, fr, ro } as const;

// The option selectors of a top level `{name, plural, ...}` message, read
// by brace depth so the text inside each option never counts.
function pluralSelectors(template: string): string[] {
  const body = template.replace(/^\{\s*\w+\s*,\s*plural\s*,/, "").replace(/\}$/, "");
  const selectors: string[] = [];
  let depth = 0;
  let token = "";
  for (const char of body) {
    if (char === "{") {
      if (depth === 0) selectors.push(token.trim());
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      token = "";
    } else if (depth === 0) {
      token += char;
    }
  }
  return selectors;
}

// A translator stand in whose raw() reads straight from a real catalog's
// Export namespace, so the test sees exactly what next-intl would hand over.
function translatorFor(catalog: { Export: Record<string, string> }) {
  const t = vi.fn() as unknown as { raw: (key: string) => string };
  t.raw = vi.fn((key: string) => catalog.Export[key]);
  return t;
}

describe("getExportMessages", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  // covers: spec 0006 AC-9
  it.each(Object.entries(CATALOGS))(
    "returns the %s locale with every Export string raw, plurals untouched",
    async (locale, catalog) => {
      vi.mocked(getTranslations).mockResolvedValue(translatorFor(catalog) as never);
      vi.mocked(getLocale).mockResolvedValue(locale);

      const result = await getExportMessages();

      expect(getTranslations).toHaveBeenCalledWith("Export");
      expect(result.locale).toBe(locale);
      expect(result.messages).toEqual(catalog.Export);
      // Raw means the ICU source, for formatPlural on the client.
      expect(result.messages.tooMany).toContain("{minutes, plural,");
    },
  );

  it("asks for exactly the shared key list, nothing more", async () => {
    const t = translatorFor(en);
    vi.mocked(getTranslations).mockResolvedValue(t as never);
    vi.mocked(getLocale).mockResolvedValue("en");

    const result = await getExportMessages();

    expect(Object.keys(result.messages)).toEqual([...EXPORT_MESSAGE_KEYS]);
    expect(vi.mocked(t.raw).mock.calls.map(([key]) => key)).toEqual([...EXPORT_MESSAGE_KEYS]);
  });
});

// covers: spec 0006 AC-9. The catalogs are the contract the hook and
// formatPlural read; a missing key or plural category shows up as raw
// ICU text in a toast.
describe("Export catalogs", () => {
  const pluralCategories: Record<keyof typeof CATALOGS, string[]> = {
    en: ["one", "other"],
    es: ["one", "other"],
    fr: ["one", "many", "other"],
    ro: ["one", "few", "other"],
  };

  it.each(Object.entries(CATALOGS))("%s holds exactly the Export keys", (_, catalog) => {
    expect(Object.keys(catalog.Export).sort()).toEqual([...EXPORT_MESSAGE_KEYS].sort());
    for (const value of Object.values(catalog.Export)) {
      expect(value.trim()).not.toBe("");
    }
  });

  it.each(Object.entries(pluralCategories))(
    "%s tooMany has the plural categories its language needs",
    (locale, categories) => {
      const template = CATALOGS[locale as keyof typeof CATALOGS].Export.tooMany;
      expect(pluralSelectors(template)).toEqual(categories);
    },
  );

  it.each(Object.entries(CATALOGS))(
    "%s tooMany uses only the ICU subset formatPlural reads",
    (_, catalog) => {
      const template = catalog.Export.tooMany;
      expect(template).not.toMatch(/offset:/);
      expect(template).not.toMatch(/\bselect\b/);
      // A lone apostrophe (French "d'exports") is literal text in ICU;
      // only one before { } # or another ' starts quoting.
      expect(template).not.toMatch(/'[{}#']/);
    },
  );

  it.each(Object.entries(CATALOGS))("%s no longer carries Builder.exportFailed", (_, catalog) => {
    expect(catalog.Builder).not.toHaveProperty("exportFailed");
  });
});
