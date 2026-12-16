import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import fr from "../../../messages/fr.json";
import ro from "../../../messages/ro.json";

import { formatMessage, formatPlural } from "@/lib/i18n/format";

describe("formatMessage", () => {
  it("substitutes a single placeholder", () => {
    expect(formatMessage("Hello {name}", { name: "Ana" })).toBe("Hello Ana");
  });

  it("substitutes multiple placeholders", () => {
    expect(formatMessage("{a} and {b}", { a: "one", b: "two" })).toBe("one and two");
  });

  it("substitutes a numeric value by stringifying it", () => {
    expect(formatMessage("Resend code ({seconds}s)", { seconds: 30 })).toBe("Resend code (30s)");
  });

  it("substitutes the same placeholder repeated more than once", () => {
    expect(formatMessage("{x}-{x}", { x: "a" })).toBe("a-a");
  });

  it("leaves an unmatched placeholder untouched", () => {
    expect(formatMessage("Hi {name}, {missing}", { name: "Ana" })).toBe("Hi Ana, {missing}");
  });

  it("returns the template unchanged when it has no placeholders", () => {
    expect(formatMessage("plain text", { unused: "x" })).toBe("plain text");
  });

  it("does not touch braces that aren't a bare word token", () => {
    expect(formatMessage("literal {} braces", {})).toBe("literal {} braces");
  });
});

describe("formatPlural", () => {
  const MINUTES = "{minutes, plural, one {# minute} few {# minute} other {# de minute}}";

  // covers: spec 0006 AC-9
  it.each([
    ["en", 1, "1 min"],
    ["en", 2, "2 mins"],
    ["ro", 1, "1 minute"],
    ["ro", 2, "2 minute"],
    ["ro", 19, "19 minute"],
    ["ro", 20, "20 de minute"],
  ])("picks the %s form for %s", (locale, count, expected) => {
    const template = locale === "en" ? "{minutes, plural, one {# min} other {# mins}}" : MINUTES;
    expect(formatPlural(template, locale, "minutes", count)).toBe(expected);
  });

  it("prefers an exact match, and keeps the text around the plural", () => {
    expect(
      formatPlural("Wait {n, plural, =0 {no time} other {# s}}, then retry.", "en", "n", 0),
    ).toBe("Wait no time, then retry.");
  });

  it("falls back to other when the locale's category is missing", () => {
    expect(formatPlural("{n, plural, other {# things}}", "ro", "n", 3)).toBe("3 things");
  });

  it("formats the count for the locale", () => {
    expect(formatPlural("{n, plural, other {#}}", "en", "n", 1000)).toBe("1,000");
  });

  it("keeps nested braces inside an option", () => {
    expect(formatPlural("{n, plural, other {a {b} c}}", "en", "n", 2)).toBe("a {b} c");
  });

  it.each([
    ["no plural for that name", "{other, plural, other {x}}"],
    ["an option with no body", "{n, plural, other"],
    ["an unclosed option", "{n, plural, other {x"],
    ["an unclosed plural", "{n, plural, other {x}"],
  ])("returns the template unchanged for %s", (_, template) => {
    expect(formatPlural(template, "en", "n", 2)).toBe(template);
  });
});

// covers: spec 0006 AC-9. The client formatter must say exactly what
// next-intl says on the server, for every catalog and every wait the
// export budget can ask for (1 to 60 minutes).
describe("formatPlural matches next-intl on the Export catalogs", () => {
  it.each([
    ["en", en],
    ["es", es],
    ["fr", fr],
    ["ro", ro],
  ] as const)("%s", (locale, catalog) => {
    const t = createTranslator({ locale, messages: catalog, namespace: "Export" });
    for (let minutes = 1; minutes <= 60; minutes++) {
      expect(formatPlural(catalog.Export.tooMany, locale, "minutes", minutes)).toBe(
        t("tooMany", { minutes }),
      );
    }
  });
});
