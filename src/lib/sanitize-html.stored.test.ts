import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import {
  logStoredHtmlChange,
  sanitizeStoredResume,
  type StoredHtmlFields,
} from "@/lib/sanitize-html";

// Rows read from the database can hold any shape; the tests say so.
const asStored = (doc: object) => doc as StoredHtmlFields;

const DIRTY = "<p>ok</p><script>x</script>";

describe("sanitizeStoredResume", () => {
  it("returns null and no changes for a missing document", () => {
    expect(sanitizeStoredResume(null)).toEqual({ doc: null, changed: [] });
  });

  it("leaves a document with no HTML sections as it is", () => {
    const doc = asStored({ _id: "r1", name: "Main" });
    expect(sanitizeStoredResume(doc)).toEqual({ doc, changed: [] });
  });

  it("returns a new object, even when clean, and never mutates its input", () => {
    const doc = { employment: [{ description: DIRTY }], coverLetter: { body: "<p>hi</p>" } };
    const { doc: clean } = sanitizeStoredResume(doc);
    expect(clean).not.toBe(doc);
    expect(clean?.employment).not.toBe(doc.employment);
    expect(doc.employment[0].description).toBe(DIRTY);
  });

  it("leaves a field that is not a string alone", () => {
    const doc = asStored({
      employment: [{ id: "e1" }, { description: null }],
      coverLetter: { body: 7 },
      customSections: [{ title: "No items" }],
    });
    expect(sanitizeStoredResume(doc)).toEqual({ doc, changed: [] });
  });

  it("names every changed path with its section, index and field", () => {
    const { changed } = sanitizeStoredResume({
      employment: [{ description: "<p>a</p>" }, { description: DIRTY }],
      education: [{ description: DIRTY }],
      customSections: [{ items: [] }, { items: [{ description: "x" }, { description: DIRTY }] }],
      coverLetter: { body: DIRTY },
    });
    expect(changed).toEqual([
      "employment.1.description",
      "education.0.description",
      "customSections.1.items.1.description",
      "coverLetter.body",
    ]);
  });
});

describe("logStoredHtmlChange", () => {
  let info: MockInstance<typeof console.info>;

  beforeEach(() => {
    info = vi.spyOn(console, "info").mockImplementation(() => {});
  });

  afterEach(() => {
    info.mockRestore();
  });

  it("logs nothing when no field changed", () => {
    logStoredHtmlChange("clean-1", "getSharedResume", []);
    expect(info).not.toHaveBeenCalled();
  });

  it("keeps the first 20 paths and the full count", () => {
    const paths = Array.from({ length: 25 }, (_, i) => `employment.${i}.description`);
    logStoredHtmlChange("many-1", "listUserResumes", paths);
    expect(JSON.parse(String(info.mock.calls[0][0]))).toEqual({
      type: "security",
      event: "stored_html_changed",
      resumeId: "many-1",
      loader: "listUserResumes",
      paths: paths.slice(0, 20),
      pathCount: 25,
    });
  });

  it("logs each resume id once", () => {
    logStoredHtmlChange("once-1", "getActiveResume", ["coverLetter.body"]);
    logStoredHtmlChange("once-1", "getSharedResume", ["coverLetter.body"]);
    logStoredHtmlChange("once-2", "getActiveResume", ["coverLetter.body"]);
    expect(info).toHaveBeenCalledTimes(2);
  });

  // The production build holds this module twice, once for pages and once
  // for route handlers (the share page and its OG image, for example). Both
  // copies run in one server process and must share one record.
  it("logs a resume id once even across two loaded copies of the module", async () => {
    vi.resetModules();
    const other = await import("@/lib/sanitize-html");
    expect(other.logStoredHtmlChange).not.toBe(logStoredHtmlChange);

    logStoredHtmlChange("copies-1", "getSharedResume", ["coverLetter.body"]);
    other.logStoredHtmlChange("copies-1", "getSharedResume", ["coverLetter.body"]);
    expect(info).toHaveBeenCalledTimes(1);
  });
});

// Spec 0005, AC-6: the read side wall for links.
describe("sanitizeStoredResume links", () => {
  it("drops unsafe links, prefixes scheme-less ones and reports each by its stored index", () => {
    const safe = { id: "a", url: "https://ok.com" };
    const { doc, changed } = sanitizeStoredResume(
      asStored({
        links: [
          { id: "b", url: "javascript:alert(1)" },
          safe,
          { id: "c", url: "example.com" },
          { id: "d", url: "tel:123" },
        ],
      }),
    );
    expect(doc?.links).toEqual([safe, { id: "c", url: "https://example.com" }]);
    expect(changed).toEqual(["links.0.url", "links.2.url", "links.3.url"]);
  });

  it("keeps a long stored URL: the read side never drops a link for its length", () => {
    const long = `https://example.com/${"a".repeat(181)}`;
    expect(long).toHaveLength(201);
    const { doc, changed } = sanitizeStoredResume(asStored({ links: [{ url: long }] }));
    expect(doc?.links).toEqual([{ url: long }]);
    expect(changed).toEqual([]);
  });

  it("passes empty and non string URLs through unchanged", () => {
    const links = [{ url: "" }, { url: 5 }, {}];
    const { doc, changed } = sanitizeStoredResume(asStored({ links }));
    expect(doc?.links).toEqual(links);
    expect(changed).toEqual([]);
  });

  it("never mutates the stored links", () => {
    const links = [{ url: "example.com" }];
    sanitizeStoredResume(asStored({ links }));
    expect(links[0].url).toBe("example.com");
  });
});
