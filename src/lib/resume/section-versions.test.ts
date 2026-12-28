import { describe, expect, it } from "vitest";

import { CHECKED_SECTIONS, resolveSectionVersions } from "@/lib/resume/section-versions";
import { ResumeModel } from "@/models/Resume";

// Spec 0014, data model.
describe("section versions", () => {
  it("reads a missing object or counter as 0", () => {
    const zeros = Object.fromEntries(CHECKED_SECTIONS.map((section) => [section, 0]));
    expect(resolveSectionVersions(undefined)).toEqual(zeros);
    expect(resolveSectionVersions({ skills: 4, links: null })).toEqual({ ...zeros, skills: 4 });
  });

  it("is declared on the model for every checked section, with no default", () => {
    for (const section of CHECKED_SECTIONS) {
      expect(ResumeModel.schema.path(`sectionVersions.${section}`)).toBeDefined();
    }
    expect(new ResumeModel({}).toObject()).not.toHaveProperty("sectionVersions");
  });
});
