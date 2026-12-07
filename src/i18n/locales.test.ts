import { describe, expect, it } from "vitest";

import {
  DEFAULT_LOCALE,
  LOCALE_FLAGS,
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  isSupportedLocale,
  localeDisplayName,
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

describe("localeDisplayName", () => {
  it("pairs the flag with the language name", () => {
    expect(localeDisplayName("en")).toBe("🇺🇸 English");
    expect(localeDisplayName("ro")).toBe("🇷🇴 Română");
  });

  it("uses endonyms, not English names", () => {
    expect(localeDisplayName("es")).toContain("Español");
    expect(localeDisplayName("fr")).toContain("Français");
  });

  it("covers every supported locale with both parts present", () => {
    for (const locale of SUPPORTED_LOCALES) {
      const display = localeDisplayName(locale);
      expect(display).toContain(LOCALE_FLAGS[locale]);
      expect(display).toContain(LOCALE_LABELS[locale]);
    }
  });

  // The switcher renders this straight into the trigger, so an unsupported
  // cookie value must still produce a label rather than an empty control.
  it.each([
    ["an unsupported locale", "de"],
    ["an empty string", ""],
    ["undefined", undefined],
  ])("falls back to the default locale for %s", (_label, value) => {
    expect(localeDisplayName(value)).toBe(localeDisplayName(DEFAULT_LOCALE));
  });

  it("is the single spelling shared by the trigger and the options", () => {
    // Guards the drift this helper was extracted to kill: the trigger used
    // to render a bare flag while the options rendered flag + name.
    expect(localeDisplayName("fr")).toBe(`${LOCALE_FLAGS.fr} ${LOCALE_LABELS.fr}`);
  });
});
