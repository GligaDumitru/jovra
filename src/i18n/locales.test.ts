import { describe, expect, it } from "vitest";

import {
  DEFAULT_LOCALE,
  LOCALE_FLAGS,
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  isSupportedLocale,
} from "@/i18n/locales";

describe("isSupportedLocale", () => {
  it("returns true for every supported locale", () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(isSupportedLocale(locale)).toBe(true);
    }
  });

  it("returns false for an unsupported locale string", () => {
    expect(isSupportedLocale("de")).toBe(false);
  });

  it("returns false for undefined", () => {
    expect(isSupportedLocale(undefined)).toBe(false);
  });

  it("returns false for an empty string", () => {
    expect(isSupportedLocale("")).toBe(false);
  });
});

describe("locale data", () => {
  it("has a label and a flag for every supported locale", () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(LOCALE_LABELS[locale]).toBeTruthy();
      expect(LOCALE_FLAGS[locale]).toBeTruthy();
    }
  });

  it("defaults to English", () => {
    expect(DEFAULT_LOCALE).toBe("en");
  });

  it("includes Romanian, explicitly requested alongside the top 5 world languages", () => {
    expect(SUPPORTED_LOCALES).toContain("ro");
  });
});
