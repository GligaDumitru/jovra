import { describe, expect, it } from "vitest";

import { DeletedResumeEntryModel } from "@/models/DeletedResumeEntry";

describe("DeletedResumeEntryModel schema validation", () => {
  it("accepts a valid tombstone", () => {
    const doc = new DeletedResumeEntryModel({
      section: "employment",
      data: { company: "Acme" },
    });
    expect(doc.validateSync()).toBeUndefined();
  });

  it("requires a section", () => {
    const doc = new DeletedResumeEntryModel({ data: {} });
    const error = doc.validateSync();
    expect(error?.errors.section).toBeDefined();
  });

  it("rejects an unknown section", () => {
    const doc = new DeletedResumeEntryModel({ section: "hobbies", data: {} });
    const error = doc.validateSync();
    expect(error?.errors.section).toBeDefined();
  });

  it("accepts 'languages' — the section added late for Epic 14", () => {
    const doc = new DeletedResumeEntryModel({ section: "languages", data: {} });
    expect(doc.validateSync()).toBeUndefined();
  });

  it("accepts every documented section", () => {
    for (const section of ["employment", "education", "skills", "languages", "links", "custom"]) {
      const doc = new DeletedResumeEntryModel({ section, data: {} });
      expect(doc.validateSync()).toBeUndefined();
    }
  });

  it("requires data", () => {
    const doc = new DeletedResumeEntryModel({ section: "employment" });
    const error = doc.validateSync();
    expect(error?.errors.data).toBeDefined();
  });

  it("defaults customSectionId to null", () => {
    const doc = new DeletedResumeEntryModel({ section: "custom", data: {} });
    expect(doc.customSectionId).toBeNull();
  });

  it("defaults deletedAt to roughly now", () => {
    const before = Date.now();
    const doc = new DeletedResumeEntryModel({ section: "employment", data: {} });
    const after = Date.now();
    expect(doc.deletedAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(doc.deletedAt.getTime()).toBeLessThanOrEqual(after);
  });
});
