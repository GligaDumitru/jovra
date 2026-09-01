import { describe, expect, it } from "vitest";

import { PHONE_COUNTRIES, getFlagEmoji, getPhoneCountry } from "@/lib/resume/phone-countries";

describe("PHONE_COUNTRIES", () => {
  it("has 50 entries", () => {
    expect(PHONE_COUNTRIES).toHaveLength(50);
  });

  it("has no duplicate ISO codes", () => {
    const codes = PHONE_COUNTRIES.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("explicitly includes Romania", () => {
    expect(PHONE_COUNTRIES.find((c) => c.code === "RO")).toEqual({
      code: "RO",
      name: "Romania",
      dialCode: "+40",
    });
  });

  it("every dial code starts with +", () => {
    for (const country of PHONE_COUNTRIES) {
      expect(country.dialCode.startsWith("+")).toBe(true);
    }
  });
});

describe("getPhoneCountry", () => {
  it("returns the matching country for a known code", () => {
    expect(getPhoneCountry("US")).toEqual({
      code: "US",
      name: "United States",
      dialCode: "+1",
    });
  });

  it("returns undefined for an unknown code", () => {
    expect(getPhoneCountry("ZZ")).toBeUndefined();
  });

  it("returns undefined for an empty string", () => {
    expect(getPhoneCountry("")).toBeUndefined();
  });
});

describe("getFlagEmoji", () => {
  it("derives the US flag from its ISO code", () => {
    expect(getFlagEmoji("US")).toBe("🇺🇸");
  });

  it("derives the Romanian flag from its ISO code", () => {
    expect(getFlagEmoji("RO")).toBe("🇷🇴");
  });

  it("is case-insensitive", () => {
    expect(getFlagEmoji("us")).toBe(getFlagEmoji("US"));
  });

  it("matches every country in the list without throwing", () => {
    for (const country of PHONE_COUNTRIES) {
      expect(() => getFlagEmoji(country.code)).not.toThrow();
      expect(getFlagEmoji(country.code)).toHaveLength(4); // two surrogate-pair code points
    }
  });
});
