import { describe, expect, it } from "vitest";

import { dateRange, formatMonthYear, initials } from "@/lib/resume/format";

describe("formatMonthYear", () => {
  it("leaves the value as is for iso", () => {
    expect(formatMonthYear("2024-03", "iso")).toBe("2024-03");
  });

  it("formats numeric-slash as MM/YYYY", () => {
    expect(formatMonthYear("2024-03", "numeric-slash")).toBe("03/2024");
  });

  it("formats short-month-year with an English month name", () => {
    expect(formatMonthYear("2024-03", "short-month-year")).toBe("Mar 2024");
    expect(formatMonthYear("2024-12", "short-month-year")).toBe("Dec 2024");
  });

  it("keeps an out of range month as typed", () => {
    expect(formatMonthYear("2024-13", "short-month-year")).toBe("2024-13");
    expect(formatMonthYear("2024-00", "short-month-year")).toBe("2024-00");
  });

  it("keeps a value that is not YYYY-MM as typed", () => {
    expect(formatMonthYear("Spring 2024", "numeric-slash")).toBe("Spring 2024");
  });
});

describe("dateRange", () => {
  it("is empty with no dates and not current", () => {
    expect(dateRange("", "", false, "iso")).toBe("");
  });

  it("joins start and end with an en dash", () => {
    expect(dateRange("2020-01", "2022-06", false, "numeric-slash")).toBe("01/2020 – 06/2022");
  });

  it("shows Present for a current entry, ignoring the end date", () => {
    expect(dateRange("2020-01", "2022-06", true, "iso")).toBe("2020-01 – Present");
  });

  it("shows ? for a missing start or end", () => {
    expect(dateRange("", "2022-06", false, "iso")).toBe("? – 2022-06");
    expect(dateRange("2020-01", "", false, "iso")).toBe("2020-01 – ?");
    expect(dateRange("", "", true, "iso")).toBe("? – Present");
  });
});

describe("initials", () => {
  it("takes the first and last name's first letters, upper cased", () => {
    expect(initials("ada mary lovelace")).toBe("AL");
  });

  it("takes one letter for a single name", () => {
    expect(initials("  Ada ")).toBe("A");
  });

  it("is empty for a blank name", () => {
    expect(initials("   ")).toBe("");
  });
});
