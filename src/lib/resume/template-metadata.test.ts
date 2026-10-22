import { describe, expect, it } from "vitest";

import { TEMPLATE_METADATA, matchesFilter } from "@/lib/resume/template-metadata";
import { TEMPLATE_IDS } from "@/lib/validations/resume";

describe("TEMPLATE_METADATA", () => {
  it("has an entry for every template id", () => {
    for (const id of TEMPLATE_IDS) {
      expect(TEMPLATE_METADATA[id]).toBeDefined();
    }
  });

  it("only minimal supports DOCX export", () => {
    for (const id of TEMPLATE_IDS) {
      expect(TEMPLATE_METADATA[id].supportsDocxExport).toBe(id === "minimal");
    }
  });

  it("only essential, professional, banner, confetti, ledger, atelier, and milan are two-column", () => {
    const twoColumnIds = [
      "essential",
      "professional",
      "banner",
      "confetti",
      "ledger",
      "atelier",
      "milan",
    ];
    for (const id of TEMPLATE_IDS) {
      expect(TEMPLATE_METADATA[id].columns).toBe(twoColumnIds.includes(id) ? 2 : 1);
    }
  });

  it("two-column templates are not ATS-friendly", () => {
    for (const id of TEMPLATE_IDS) {
      if (TEMPLATE_METADATA[id].columns === 2) {
        expect(TEMPLATE_METADATA[id].atsFriendly).toBe(false);
      }
    }
  });
});

describe("matchesFilter", () => {
  it("'all' matches every template", () => {
    for (const id of TEMPLATE_IDS) {
      expect(matchesFilter(id, "all")).toBe(true);
    }
  });

  it("'two-column' matches essential, professional, banner, confetti, ledger, and atelier", () => {
    expect(matchesFilter("essential", "two-column")).toBe(true);
    expect(matchesFilter("professional", "two-column")).toBe(true);
    expect(matchesFilter("banner", "two-column")).toBe(true);
    expect(matchesFilter("confetti", "two-column")).toBe(true);
    expect(matchesFilter("ledger", "two-column")).toBe(true);
    expect(matchesFilter("atelier", "two-column")).toBe(true);
    expect(matchesFilter("minimal", "two-column")).toBe(false);
  });

  it("'ats' matches only single-column templates", () => {
    expect(matchesFilter("minimal", "ats")).toBe(true);
    expect(matchesFilter("essential", "ats")).toBe(false);
  });

  it("'docx' matches only minimal", () => {
    expect(matchesFilter("minimal", "docx")).toBe(true);
    expect(matchesFilter("modern", "docx")).toBe(false);
  });
});
