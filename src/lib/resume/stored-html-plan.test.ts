import mongoose from "mongoose";
import { describe, expect, it } from "vitest";

import {
  planStoredHtmlRow,
  STORED_HTML_PROJECTION,
  storedHtmlUpdate,
} from "@/lib/resume/stored-html-plan";
import { HTML_FIELD_MAX } from "@/lib/validations/resume";

const DIRTY = '<p>ok</p><img src=x onerror="x">';
const UPDATED_AT = new Date("2026-12-01T00:00:00Z");

describe("planStoredHtmlRow", () => {
  it("lists nothing for a clean resume", () => {
    expect(
      planStoredHtmlRow({
        _id: "r1",
        employment: [{ description: "<p>ok</p>" }],
        coverLetter: { body: "" },
      }),
    ).toEqual({ resumeId: "r1", changedPaths: [], changes: [], overCap: [] });
  });

  it("lists each changed field with its cleaned value", () => {
    const plan = planStoredHtmlRow({
      _id: new mongoose.Types.ObjectId("6740000000000000000000a1"),
      employment: [{}, { description: DIRTY }],
      customSections: [{ items: [{ description: '<a href="//evil.com">x</a>' }] }],
      coverLetter: { body: "<script>x</script>" },
    });
    expect(plan).toEqual({
      resumeId: "6740000000000000000000a1",
      changedPaths: [
        "employment.1.description",
        "customSections.0.items.0.description",
        "coverLetter.body",
      ],
      changes: [
        { path: "employment.1.description", value: "<p>ok</p>" },
        {
          path: "customSections.0.items.0.description",
          value: '<a href="https://evil.com">x</a>',
        },
        { path: "coverLetter.body", value: "" },
      ],
      overCap: [],
    });
  });

  it("reports a field over the cap with its length, and a field at the cap not at all", () => {
    const over = "a".repeat(HTML_FIELD_MAX + 1);
    const at = "b".repeat(HTML_FIELD_MAX);
    const plan = planStoredHtmlRow({
      _id: "r2",
      education: [{ description: at }],
      customSections: [{}, { items: [{ description: over }] }],
      coverLetter: { body: over },
    });
    expect(plan.overCap).toEqual([
      { path: "customSections.1.items.0.description", length: HTML_FIELD_MAX + 1 },
      { path: "coverLetter.body", length: HTML_FIELD_MAX + 1 },
    ]);
    expect(plan.changes).toEqual([]);
  });

  // Spec 0005, AC-6: a dropped link shifts every index after it, so the
  // whole array is written back, while the report names each path.
  it("writes links back as one whole array and reports each changed or dropped path", () => {
    const keep = { id: "a", label: "Site", url: "https://ok.com", type: "other" };
    const plan = planStoredHtmlRow({
      _id: "r4",
      links: [
        { id: "b", label: "x", url: "javascript:alert(1)", type: "other" },
        keep,
        { id: "c", label: "y", url: "example.com", type: "portfolio" },
        { id: "d", label: "z", url: "mailto:a@b.co", type: "other" },
      ],
    });
    expect(plan.changedPaths).toEqual(["links.0.url", "links.2.url", "links.3.url"]);
    expect(plan.changes).toEqual([
      {
        path: "links",
        value: [keep, { id: "c", label: "y", url: "https://example.com", type: "portfolio" }],
      },
    ]);
  });

  it("leaves clean links out of the plan", () => {
    const plan = planStoredHtmlRow({ _id: "r5", links: [{ url: "https://ok.com" }, { url: "" }] });
    expect(plan.changes).toEqual([]);
  });

  it("reports an over cap summary and never plans a change for it", () => {
    const plan = planStoredHtmlRow({
      _id: "r6",
      personalDetails: { summary: "s".repeat(HTML_FIELD_MAX + 1) },
    });
    expect(plan.overCap).toEqual([{ path: "personalDetails.summary", length: HTML_FIELD_MAX + 1 }]);
    expect(plan.changes).toEqual([]);
  });

  it("skips fields that are not strings", () => {
    expect(
      planStoredHtmlRow({ _id: "r3", employment: [{ description: 5 }], coverLetter: null }),
    ).toEqual({ resumeId: "r3", changedPaths: [], changes: [], overCap: [] });
  });
});

describe("storedHtmlUpdate", () => {
  const changes = [
    { path: "employment.1.description", value: "<p>ok</p>" },
    { path: "coverLetter.body", value: "" },
  ];

  it("sets the whole links array, never a links.N.url path", () => {
    const { update } = storedHtmlUpdate({ _id: "r1", updatedAt: UPDATED_AT }, [
      { path: "links", value: [{ url: "https://ok.com" }] },
    ]);
    expect(update).toEqual({ $set: { links: [{ url: "https://ok.com" }] } });
  });

  it("sets every changed path in one update matched on the updatedAt it read", () => {
    expect(storedHtmlUpdate({ _id: "r1", updatedAt: UPDATED_AT }, changes)).toEqual({
      filter: { _id: "r1", updatedAt: UPDATED_AT },
      update: { $set: { "employment.1.description": "<p>ok</p>", "coverLetter.body": "" } },
      options: { timestamps: false },
    });
  });

  it("matches a row with no updatedAt only while it still has none", () => {
    const { filter } = storedHtmlUpdate({ _id: "r1" }, changes);
    expect(filter.updatedAt).toMatchObject({ $exists: false });
    // Trusted, so the app's sanitizeFilter does not strip the operator.
    expect(mongoose.trusted({ $exists: false })).toEqual(filter.updatedAt);
  });

  it("projects only the scan's fields", () => {
    expect(Object.keys(STORED_HTML_PROJECTION)).toEqual([
      "updatedAt",
      "employment.description",
      "education.description",
      "customSections.items.description",
      "coverLetter.body",
      "links",
      "personalDetails.summary",
    ]);
  });
});
