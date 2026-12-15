import { describe, expect, it } from "vitest";
import type { z } from "zod";

import {
  SECTION_CAPS,
  customSectionSchema,
  customSectionsSchema,
  educationSchema,
  employmentSchema,
  languagesSchema,
  linksSchema,
  sectionOrderSchema,
  skillsSchema,
} from "@/lib/validations/resume";

// Spec 0003 AC-10: every list in a resume has a ceiling, and every entry id
// is bounded, so one save cannot store an unbounded document.

const dates = { startDate: "", endDate: "", current: false, description: "" };

const factories = {
  links: (i: number) => ({ id: `l${i}`, label: "", url: "", type: "other" }),
  employment: (i: number) => ({ id: `e${i}`, company: "", title: "", location: "", ...dates }),
  education: (i: number) => ({ id: `d${i}`, school: "", degree: "", field: "", ...dates }),
  skills: (i: number) => ({ id: `s${i}`, name: `Skill ${i}` }),
  languages: (i: number) => ({ id: `g${i}`, name: `Language ${i}` }),
  customSections: (i: number) => ({ id: `c${i}`, title: "", items: [] }),
  sectionOrder: (i: number) => `custom:${i}`,
};

type Case = { name: string; schema: z.ZodType; cap: number; make: (i: number) => unknown };

const cases: Case[] = [
  { name: "links", schema: linksSchema, cap: SECTION_CAPS.links, make: factories.links },
  {
    name: "employment",
    schema: employmentSchema,
    cap: SECTION_CAPS.employment,
    make: factories.employment,
  },
  {
    name: "education",
    schema: educationSchema,
    cap: SECTION_CAPS.education,
    make: factories.education,
  },
  { name: "skills", schema: skillsSchema, cap: SECTION_CAPS.skills, make: factories.skills },
  {
    name: "languages",
    schema: languagesSchema,
    cap: SECTION_CAPS.languages,
    make: factories.languages,
  },
  {
    name: "custom sections",
    schema: customSectionsSchema,
    cap: SECTION_CAPS.customSections,
    make: factories.customSections,
  },
  {
    name: "section order",
    schema: sectionOrderSchema,
    cap: SECTION_CAPS.sectionOrder,
    make: factories.sectionOrder,
  },
];

function list<T>(count: number, make: (i: number) => T): T[] {
  return Array.from({ length: count }, (_, i) => make(i));
}

describe("section caps", () => {
  it("match the numbers in spec 0003", () => {
    expect(SECTION_CAPS).toEqual({
      links: 20,
      employment: 50,
      education: 50,
      skills: 100,
      languages: 30,
      customSections: 20,
      customSectionItems: 50,
      sectionOrder: 30,
    });
  });

  it.each(cases)("$name accepts exactly its cap", ({ schema, cap, make }) => {
    expect(schema.safeParse(list(cap, make)).success).toBe(true);
  });

  it.each(cases)("$name refuses one entry over its cap", ({ schema, cap, make }) => {
    const result = schema.safeParse(list(cap + 1, make));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ code: "too_big", origin: "array" });
  });

  it("caps the items inside one custom section", () => {
    const item = (i: number) => ({
      id: `i${i}`,
      heading: "",
      subheading: "",
      dateRange: "",
      description: "",
    });
    const atCap = { id: "c1", title: "", items: list(SECTION_CAPS.customSectionItems, item) };
    const overCap = { ...atCap, items: list(SECTION_CAPS.customSectionItems + 1, item) };

    expect(customSectionSchema.safeParse(atCap).success).toBe(true);
    expect(customSectionSchema.safeParse(overCap).success).toBe(false);
  });
});

describe("entry ids", () => {
  it.each(cases.filter((c) => c.name !== "section order"))(
    "$name refuses an empty id and one over 64 characters",
    ({ schema, make }) => {
      const entry = make(0) as Record<string, unknown>;
      expect(schema.safeParse([{ ...entry, id: "x".repeat(64) }]).success).toBe(true);
      expect(schema.safeParse([{ ...entry, id: "x".repeat(65) }]).success).toBe(false);
      expect(schema.safeParse([{ ...entry, id: "" }]).success).toBe(false);
      expect(schema.safeParse([{ ...entry, id: { $ne: null } }]).success).toBe(false);
    },
  );
});
