import { describe, expect, it } from "vitest";

import { dateRange, formatMonthYear, initials, rangeText } from "@/lib/resume/format";
import { documentText } from "@/lib/test/translations";

const en = documentText("en");

describe("formatMonthYear", () => {
  it("leaves the value as is for iso", () => {
    expect(formatMonthYear("2024-03", "iso", "en")).toBe("2024-03");
  });

  it("formats numeric-slash as MM/YYYY", () => {
    expect(formatMonthYear("2024-03", "numeric-slash", "en")).toBe("03/2024");
  });

  it("formats short-month-year with an English month name", () => {
    expect(formatMonthYear("2024-03", "short-month-year", "en")).toBe("Mar 2024");
    expect(formatMonthYear("2024-12", "short-month-year", "en")).toBe("Dec 2024");
  });

  it("writes every English short month as before", () => {
    const months = Array.from({ length: 12 }, (_, i) =>
      formatMonthYear(`2024-${String(i + 1).padStart(2, "0")}`, "short-month-year", "en"),
    );
    expect(months.join(",")).toBe(
      "Jan 2024,Feb 2024,Mar 2024,Apr 2024,May 2024,Jun 2024,Jul 2024,Aug 2024,Sep 2024,Oct 2024,Nov 2024,Dec 2024",
    );
  });

  it("names the month in the document's language", () => {
    expect(formatMonthYear("2024-01", "short-month-year", "fr")).toBe("janv. 2024");
    expect(formatMonthYear("2024-08", "short-month-year", "ro")).toBe("aug. 2024");
  });

  it("keeps an out of range month as typed", () => {
    expect(formatMonthYear("2024-13", "short-month-year", "en")).toBe("2024-13");
    expect(formatMonthYear("2024-00", "short-month-year", "en")).toBe("2024-00");
  });

  it("keeps a value that is not YYYY-MM as typed", () => {
    expect(formatMonthYear("Spring 2024", "numeric-slash", "en")).toBe("Spring 2024");
  });
});

describe("dateRange", () => {
  it("is empty with no dates and not current", () => {
    expect(dateRange("", "", false, "iso", en)).toBe("");
  });

  it("joins start and end with an en dash", () => {
    expect(dateRange("2020-01", "2022-06", false, "numeric-slash", en)).toBe("01/2020 – 06/2022");
  });

  it("shows Present for a current entry, ignoring the end date", () => {
    expect(dateRange("2020-01", "2022-06", true, "iso", en)).toBe("2020-01 – Present");
  });

  it("shows Present in the document's language", () => {
    expect(dateRange("2020-01", "", true, "iso", documentText("fr"))).toBe("2020-01 – Aujourd'hui");
    expect(dateRange("2020-01", "", true, "iso", documentText("ro"))).toBe("2020-01 – Prezent");
  });

  it("shows ? for a missing start or end", () => {
    expect(dateRange("", "2022-06", false, "iso", en)).toBe("? – 2022-06");
    expect(dateRange("2020-01", "", false, "iso", en)).toBe("2020-01 – ?");
    expect(dateRange("", "", true, "iso", en)).toBe("? – Present");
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

// covers: spec 0013 AC-3 (the builder's collapsed rows use the UI word)
describe("rangeText", () => {
  it("joins raw values and uses the caller's word for a current entry", () => {
    expect(rangeText("2020-01", "", true, "Aujourd'hui")).toBe("2020-01 – Aujourd'hui");
    expect(rangeText("", "2022-01", false, "Present")).toBe("? – 2022-01");
    expect(rangeText("", "", false, "Present")).toBe("");
  });
});
