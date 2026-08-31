import { describe, expect, it } from "vitest";

import { getBulletExamples, getSummaryExamples } from "@/lib/resume/phrase-library";

describe("getBulletExamples", () => {
  it("returns engineering examples for an engineering title", () => {
    const examples = getBulletExamples("Senior Software Engineer");
    expect(examples.some((e) => e.toLowerCase().includes("ci/cd"))).toBe(true);
  });

  it("matches case-insensitively", () => {
    expect(getBulletExamples("SOFTWARE DEVELOPER")).toEqual(
      getBulletExamples("software developer"),
    );
  });

  it("categorizes by a keyword found anywhere in the title", () => {
    expect(getBulletExamples("Senior Growth Marketing Specialist")).toEqual(
      getBulletExamples("marketing"),
    );
  });

  it("checks category keywords in a fixed order, so 'head of' (management) wins over a later marketing match", () => {
    expect(getBulletExamples("Head of Growth Marketing")).toEqual(getBulletExamples("manager"));
  });

  it("falls back to generic examples for an unrecognized title", () => {
    expect(getBulletExamples("Astronaut")).toEqual(getBulletExamples(""));
  });

  it("falls back to generic examples for an empty title", () => {
    const examples = getBulletExamples("");
    expect(examples.length).toBeGreaterThan(0);
  });

  it("returns design examples for a UX title", () => {
    const examples = getBulletExamples("UX Designer");
    expect(examples.some((e) => e.toLowerCase().includes("design system"))).toBe(true);
  });

  it("returns healthcare examples for a nurse title", () => {
    const examples = getBulletExamples("Registered Nurse");
    expect(examples.some((e) => e.toLowerCase().includes("patient"))).toBe(true);
  });
});

describe("getSummaryExamples", () => {
  it("returns exactly one example per category", () => {
    expect(getSummaryExamples("Sales Manager")).toHaveLength(1);
  });

  it("returns a sales-flavored summary for a sales title", () => {
    const [summary] = getSummaryExamples("Account Executive");
    expect(summary.toLowerCase()).toContain("sales");
  });

  it("returns an engineering-flavored summary for an SRE title", () => {
    const [summary] = getSummaryExamples("SRE");
    expect(summary.toLowerCase()).toContain("engineer");
  });
});
