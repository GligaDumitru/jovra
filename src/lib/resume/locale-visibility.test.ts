import { describe, expect, it } from "vitest";

import { getLocaleVisibilityDefaults } from "@/lib/resume/locale-visibility";

describe("getLocaleVisibilityDefaults", () => {
  it("defaults to visible for Germany", () => {
    expect(getLocaleVisibilityDefaults("DE")).toEqual({
      showDateOfBirth: true,
      showMaritalStatus: true,
      showPhoto: true,
    });
  });

  it("defaults to visible for Austria, Switzerland, and France", () => {
    for (const locale of ["AT", "CH", "FR"] as const) {
      expect(getLocaleVisibilityDefaults(locale)).toEqual({
        showDateOfBirth: true,
        showMaritalStatus: true,
        showPhoto: true,
      });
    }
  });

  it("defaults to hidden for US/UK/CA", () => {
    for (const locale of ["US", "UK", "CA"] as const) {
      expect(getLocaleVisibilityDefaults(locale)).toEqual({
        showDateOfBirth: false,
        showMaritalStatus: false,
        showPhoto: false,
      });
    }
  });

  it("defaults to hidden (the conservative default) when no locale is set", () => {
    expect(getLocaleVisibilityDefaults("")).toEqual({
      showDateOfBirth: false,
      showMaritalStatus: false,
      showPhoto: false,
    });
  });
});
