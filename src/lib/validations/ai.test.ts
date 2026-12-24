import { describe, expect, it } from "vitest";

import { importedResumeSchema, keywordGapSchema, resumeCritiqueSchema } from "@/lib/validations/ai";

describe("resumeCritiqueSchema", () => {
  it("accepts a well-formed critique", () => {
    const result = resumeCritiqueSchema.safeParse({
      clarity: { score: 8, feedback: "Clear." },
      impact: { score: 6, feedback: "Could be stronger." },
      length: { score: 9, feedback: "Good length." },
      suggestions: ["Quantify more results."],
    });
    expect(result.success).toBe(true);
  });

  it("rejects a score outside 1-10", () => {
    const result = resumeCritiqueSchema.safeParse({
      clarity: { score: 11, feedback: "x" },
      impact: { score: 6, feedback: "x" },
      length: { score: 9, feedback: "x" },
      suggestions: [],
    });
    expect(result.success).toBe(false);
  });

  it("rejects more than 5 suggestions", () => {
    const result = resumeCritiqueSchema.safeParse({
      clarity: { score: 8, feedback: "x" },
      impact: { score: 6, feedback: "x" },
      length: { score: 9, feedback: "x" },
      suggestions: ["a", "b", "c", "d", "e", "f"],
    });
    expect(result.success).toBe(false);
  });
});

describe("keywordGapSchema", () => {
  it("accepts matched and missing keyword lists", () => {
    const result = keywordGapSchema.safeParse({
      matchedKeywords: ["React"],
      missingKeywords: ["Kubernetes"],
    });
    expect(result.success).toBe(true);
  });

  it("rejects more than 20 matched keywords", () => {
    const result = keywordGapSchema.safeParse({
      matchedKeywords: Array.from({ length: 21 }, (_, i) => `kw${i}`),
      missingKeywords: [],
    });
    expect(result.success).toBe(false);
  });
});

describe("importedResumeSchema", () => {
  it("rejects a payload missing the required personalDetails object entirely", () => {
    // personalDetails itself has no `.default()` (only its leaf fields
    // do) — a wholly-missing key still fails, unlike an empty {}.
    expect(importedResumeSchema.safeParse({}).success).toBe(false);
  });

  it("fills leaf defaults when personalDetails is an empty object", () => {
    const result = importedResumeSchema.safeParse({ personalDetails: {} });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.personalDetails.fullName).toBe("");
      expect(result.data.links).toEqual([]);
      expect(result.data.employment).toEqual([]);
    }
  });

  // covers: spec 0013 AC-5
  it.each([
    ["fr", "fr"],
    ["ro", "ro"],
    ["de", null],
    [null, null],
    [undefined, null],
    [42, null],
  ])("reads a detected language of %j as %j and never fails the import", (value, expected) => {
    const result = importedResumeSchema.safeParse({ personalDetails: {}, documentLanguage: value });
    expect(result.success).toBe(true);
    expect(result.data?.documentLanguage).toBe(expected);
  });

  it("fills per-field defaults for a partially specified entry", () => {
    const result = importedResumeSchema.safeParse({
      personalDetails: {},
      employment: [{ company: "Acme" }],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.employment[0]).toEqual({
        company: "Acme",
        title: "",
        location: "",
        startDate: "",
        endDate: "",
        current: false,
        description: "",
      });
    }
  });

  it("defaults a link's type to 'other' when omitted", () => {
    const result = importedResumeSchema.safeParse({
      personalDetails: {},
      links: [{ url: "https://x.com" }],
    });
    expect(result.success && result.data.links[0].type).toBe("other");
  });

  it("rejects an unknown link type", () => {
    const result = importedResumeSchema.safeParse({
      personalDetails: {},
      links: [{ url: "https://x.com", type: "twitter" }],
    });
    expect(result.success).toBe(false);
  });

  it("accepts a fully populated real-world payload", () => {
    const result = importedResumeSchema.safeParse({
      personalDetails: { fullName: "Ada Lovelace", email: "ada@example.com" },
      links: [{ label: "GitHub", url: "https://github.com/ada", type: "portfolio" }],
      employment: [
        {
          company: "Acme",
          title: "Engineer",
          startDate: "2020-01",
          endDate: "2022-01",
          current: false,
          description: "Built things.",
        },
      ],
      skills: [{ name: "TypeScript" }],
      customSections: [{ title: "Awards", items: [{ heading: "Best in Show" }] }],
    });
    expect(result.success).toBe(true);
  });
});

// Spec 0007, AC-7: an oversized model answer fails validation instead of
// reaching the UI.
describe("AI output caps", () => {
  const score = (feedback: string) => ({ score: 5, feedback });
  const critique = (feedback: string, suggestion: string) => ({
    clarity: score(feedback),
    impact: score("x"),
    length: score("x"),
    suggestions: [suggestion],
  });

  it("caps critique feedback at 500 and suggestions at 300 characters", () => {
    expect(resumeCritiqueSchema.safeParse(critique("a".repeat(500), "b".repeat(300))).success).toBe(
      true,
    );
    expect(resumeCritiqueSchema.safeParse(critique("a".repeat(501), "b")).success).toBe(false);
    expect(resumeCritiqueSchema.safeParse(critique("a", "b".repeat(301))).success).toBe(false);
  });

  it("caps each keyword at 60 characters", () => {
    expect(
      keywordGapSchema.safeParse({ matchedKeywords: ["a".repeat(60)], missingKeywords: [] })
        .success,
    ).toBe(true);
    expect(
      keywordGapSchema.safeParse({ matchedKeywords: [], missingKeywords: ["a".repeat(61)] })
        .success,
    ).toBe(false);
  });
});
