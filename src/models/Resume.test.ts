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

  // covers: spec 0013 AC-4
  it("defaults documentLanguage to 'en' when not set", () => {
    expect(new ResumeModel({}).documentLanguage).toBe("en");
  });

  it("accepts every supported documentLanguage and rejects any other", () => {
    for (const language of ["en", "es", "fr", "ro"]) {
      expect(new ResumeModel({ documentLanguage: language }).validateSync()).toBeUndefined();
    }
    const error = new ResumeModel({ documentLanguage: "de" }).validateSync();
    expect(error?.errors.documentLanguage).toBeDefined();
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

// What the index script (scripts/db/resume-indexes.ts) builds, and what
// e2e/global-setup.ts builds on the e2e database, comes from this list. Pinned so a field level `index: true` cannot quietly come back and
// give archivedAt a second definition under the same default name.
describe("ResumeModel indexes", () => {
  const indexes = ResumeModel.schema.indexes();
  const byName = new Map(indexes.map(([fields, options]) => [options.name, { fields, options }]));

  it("names every index explicitly", () => {
    expect(indexes.every(([, options]) => typeof options.name === "string")).toBe(true);
    expect([...byName.keys()].sort()).toEqual([
      "anonId_1",
      "anon_draft_ttl",
      "archived_ttl",
      "photo_pathname_1",
      "shareId_1",
      "userId_1",
      "user_active_updated",
    ]);
  });

  // Spec 0009, AC-6: the dashboard list's filter and sort.
  it("declares the dashboard index on owner, archive state and last update", () => {
    expect(byName.get("user_active_updated")).toEqual({
      fields: { userId: 1, archivedAt: 1, updatedAt: -1 },
      options: { name: "user_active_updated" },
    });
  });

  // Spec 0005, AC-10: backs the photo reference check.
  it("declares a sparse index on the photo pathname", () => {
    expect(byName.get("photo_pathname_1")).toEqual({
      fields: { "personalDetails.photo.pathname": 1 },
      options: { name: "photo_pathname_1", sparse: true },
    });
  });

  it("declares exactly one index on archivedAt, the 30 day TTL", () => {
    // Leading with archivedAt: user_active_updated holds it third, which
    // cannot clash with the TTL's name or serve its expiry.
    const onArchivedAt = indexes.filter(([fields]) => Object.keys(fields)[0] === "archivedAt");
    expect(onArchivedAt).toHaveLength(1);
    expect(byName.get("archived_ttl")).toEqual({
      fields: { archivedAt: 1 },
      options: expect.objectContaining({ expireAfterSeconds: 30 * 24 * 60 * 60 }),
    });
  });

  it("expires only signed out drafts, 90 days after their last update", () => {
    expect(byName.get("anon_draft_ttl")).toEqual({
      fields: { updatedAt: 1 },
      options: expect.objectContaining({
        expireAfterSeconds: 90 * 24 * 60 * 60,
        partialFilterExpression: { anonId: { $type: "string" } },
      }),
    });
  });

  it("keeps shareId unique and sparse", () => {
    expect(byName.get("shareId_1")?.options).toEqual(
      expect.objectContaining({ unique: true, sparse: true }),
    );
  });
});
