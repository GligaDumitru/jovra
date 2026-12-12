import { describe, expect, it } from "vitest";

import { TEMPLATE_IDS } from "@/lib/validations/resume";
import { ResumeModel } from "@/models/Resume";

// Mongoose's own in-memory validation (.validateSync()) exercises schema
// validators — required fields, enums, and the custom skills-dedup
// validator — without needing a live DB connection. What it does NOT
// exercise is DB-level constraints (unique/sparse indexes), which are
// covered by this app's E2E suite against a real database instead.
describe("ResumeModel schema validation", () => {
  it("accepts a minimal valid document (every field has a schema default)", () => {
    const doc = new ResumeModel({});
    expect(doc.validateSync()).toBeUndefined();
  });

  it("rejects a skills array with a case-insensitive duplicate name", () => {
    const doc = new ResumeModel({
      skills: [
        { id: "1", name: "TypeScript" },
        { id: "2", name: "typescript" },
      ],
    });
    const error = doc.validateSync();
    expect(error?.errors.skills?.message).toBe("Duplicate skill names are not allowed.");
  });

  it("accepts skills with distinct names", () => {
    const doc = new ResumeModel({
      skills: [
        { id: "1", name: "TypeScript" },
        { id: "2", name: "Go" },
      ],
    });
    expect(doc.validateSync()).toBeUndefined();
  });

  it("treats leading/trailing whitespace as the same skill for dedup purposes", () => {
    const doc = new ResumeModel({
      skills: [
        { id: "1", name: "Go" },
        { id: "2", name: " Go " },
      ],
    });
    const error = doc.validateSync();
    expect(error?.errors.skills).toBeDefined();
  });

  it("rejects an unknown templateId", () => {
    const doc = new ResumeModel({ templateId: "fancy" });
    const error = doc.validateSync();
    expect(error?.errors.templateId).toBeDefined();
  });

  it("accepts every known templateId", () => {
    for (const templateId of TEMPLATE_IDS) {
      const doc = new ResumeModel({ templateId });
      expect(doc.validateSync()).toBeUndefined();
    }
  });

  it("defaults name to 'Resume' when not set", () => {
    const doc = new ResumeModel({});
    expect(doc.name).toBe("Resume");
  });

  it("defaults sectionOrder to the four built-in sections", () => {
    const doc = new ResumeModel({});
    expect(doc.sectionOrder).toEqual(["employment", "education", "skills", "languages"]);
  });

  it("has no default for shareId (a sparse unique index needs the field truly absent, not null)", () => {
    const doc = new ResumeModel({});
    expect(doc.shareId).toBeUndefined();
  });

  it("requires each employment entry's id/company/title/startDate", () => {
    const doc = new ResumeModel({ employment: [{}] });
    const error = doc.validateSync();
    expect(error?.errors["employment.0.id"]).toBeDefined();
    expect(error?.errors["employment.0.company"]).toBeDefined();
    expect(error?.errors["employment.0.title"]).toBeDefined();
    expect(error?.errors["employment.0.startDate"]).toBeDefined();
  });
});
