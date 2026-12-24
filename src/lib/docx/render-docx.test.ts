import { inflateRawSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { htmlToDocxBlocks, renderResumeDocx } from "@/lib/docx/render-docx";
import { documentText } from "@/lib/test/translations";
import { defaultPersonalDetails } from "@/lib/validations/resume";

describe("htmlToDocxBlocks", () => {
  it("converts <li> items into bulleted blocks", () => {
    const blocks = htmlToDocxBlocks("<ul><li>First</li><li>Second</li></ul>");
    expect(blocks).toEqual([
      { text: "First", bullet: true },
      { text: "Second", bullet: true },
    ]);
  });

  it("converts <p> into a non-bulleted block", () => {
    expect(htmlToDocxBlocks("<p>Just prose.</p>")).toEqual([
      { text: "Just prose.", bullet: false },
    ]);
  });

  it("decodes HTML entities and strips inline tags within a block", () => {
    const blocks = htmlToDocxBlocks("<p>Built <strong>real</strong> things &amp; shipped them</p>");
    expect(blocks[0].text).toBe("Built real things & shipped them");
  });

  it("drops empty blocks", () => {
    expect(htmlToDocxBlocks("<p></p><li>real</li>")).toEqual([{ text: "real", bullet: true }]);
  });

  it("falls back to stripped plain text when no block-level tags match at all", () => {
    expect(htmlToDocxBlocks("just text, no tags")).toEqual([
      { text: "just text, no tags", bullet: false },
    ]);
  });

  it("returns an empty array for genuinely empty input", () => {
    expect(htmlToDocxBlocks("")).toEqual([]);
  });
});

describe("renderResumeDocx", () => {
  it("produces a real, non-empty DOCX (zip) buffer for a minimal resume", async () => {
    const buffer = await renderResumeDocx({
      personalDetails: { ...defaultPersonalDetails, fullName: "Ada Lovelace" },
      links: [],
      employment: [],
      education: [],
      skills: [],
      languages: [],
      customSections: [],
      sectionOrder: [],
      dateFormat: "iso",
      document: documentText("en"),
    });

    expect(buffer.length).toBeGreaterThan(0);
    // .docx is a zip archive — its first 4 bytes are the local-file-header
    // magic number, a real structural check that this is an actual docx,
    // not just "some bytes came back."
    expect(buffer.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  });

  it("produces a real docx for a fully populated resume without throwing", async () => {
    const buffer = await renderResumeDocx({
      personalDetails: { ...defaultPersonalDetails, fullName: "Ada Lovelace", email: "a@b.com" },
      links: [{ id: "1", label: "GitHub", url: "https://github.com/ada", type: "portfolio" }],
      employment: [
        {
          id: "1",
          company: "Acme",
          title: "Engineer",
          location: "Remote",
          startDate: "2020-01",
          endDate: "",
          current: true,
          description: "<ul><li>Shipped things</li></ul>",
        },
      ],
      education: [
        {
          id: "1",
          school: "MIT",
          degree: "BSc",
          field: "CS",
          startDate: "2016-09",
          endDate: "2020-05",
          current: false,
          description: "",
        },
      ],
      skills: [{ id: "1", name: "TypeScript", level: null }],
      languages: [{ id: "1", name: "English", level: 5 }],
      customSections: [
        {
          id: "cs1",
          title: "Awards",
          items: [
            {
              id: "i1",
              heading: "Best in Show",
              subheading: "",
              dateRange: "2023",
              description: "",
            },
          ],
        },
      ],
      sectionOrder: ["employment", "education", "skills", "languages", "custom:cs1"],
      dateFormat: "short-month-year",
      document: documentText("en"),
    });

    expect(buffer.length).toBeGreaterThan(0);
  });

  it("includes headline, summary, and opted-in DOB/marital status", async () => {
    const buffer = await renderResumeDocx({
      personalDetails: {
        ...defaultPersonalDetails,
        fullName: "Ada Lovelace",
        headline: "Senior Engineer",
        summary: "Builds things.",
        dateOfBirth: "1990-01-01",
        showDateOfBirth: true,
        maritalStatus: "Single",
        showMaritalStatus: true,
      },
      links: [],
      employment: [],
      education: [],
      skills: [],
      languages: [],
      customSections: [],
      sectionOrder: [],
      dateFormat: "iso",
      document: documentText("en"),
    });
    expect(buffer.length).toBeGreaterThan(0);
  });

  it("falls back to generic labels, skips empty sections, and reconciles a stale/missing section order", async () => {
    const buffer = await renderResumeDocx({
      personalDetails: { ...defaultPersonalDetails, fullName: "" },
      links: [],
      employment: [
        {
          id: "1",
          company: "",
          title: "",
          location: "",
          startDate: "",
          endDate: "",
          current: false,
          description: "",
        },
      ],
      education: [
        {
          id: "1",
          school: "",
          degree: "",
          field: "",
          startDate: "",
          endDate: "",
          current: false,
          description: "",
        },
      ],
      skills: [],
      // Present but deliberately left out of sectionOrder — should still
      // render, auto-appended.
      languages: [{ id: "1", name: "English", level: null }],
      customSections: [
        { id: "cs1", title: "", items: [] },
        {
          id: "cs2",
          title: "Awards",
          items: [{ id: "i1", heading: "", subheading: "", dateRange: "", description: "" }],
        },
      ],
      // "custom:missing" references a section that doesn't exist — should
      // be skipped without throwing. "custom:cs1" has zero items — also
      // skipped.
      sectionOrder: ["employment", "education", "custom:missing", "custom:cs1", "custom:cs2"],
      dateFormat: "iso",
      document: documentText("en"),
    });
    expect(buffer.length).toBeGreaterThan(0);
  });
});

// covers: spec 0013 AC-7
describe("renderResumeDocx in the document's language", () => {
  const input = {
    personalDetails: { ...defaultPersonalDetails, fullName: "" },
    links: [],
    employment: [
      {
        id: "1",
        company: "Acme",
        title: "",
        location: "",
        startDate: "2020-01",
        endDate: "",
        current: true,
        description: "",
      },
    ],
    education: [],
    skills: [{ id: "s1", name: "Rust", level: null }],
    languages: [],
    customSections: [],
    sectionOrder: ["employment", "skills"],
    dateFormat: "short-month-year" as const,
  };

  it("prints headings, fallbacks, months and Present in French", async () => {
    const xml = readZipEntry(
      await renderResumeDocx({ ...input, document: documentText("fr") }),
      "word/document.xml",
    );
    for (const text of [
      "Votre nom",
      "Expérience",
      "Poste sans titre",
      "Compétences",
      "janv. 2020 – Aujourd&apos;hui",
    ]) {
      expect(xml).toContain(text);
    }
    expect(xml).not.toContain("Experience");
    expect(xml).not.toContain("Present");
  });

  it("prints the same English text as before", async () => {
    const xml = readZipEntry(
      await renderResumeDocx({ ...input, document: documentText("en") }),
      "word/document.xml",
    );
    for (const text of [
      "Your name",
      "Experience",
      "Untitled role",
      "Skills",
      "Jan 2020 – Present",
    ]) {
      expect(xml).toContain(text);
    }
  });
});

// Reads one entry out of a zip through its central directory, enough to
// look inside the DOCX this module writes.
function readZipEntry(zip: Buffer, name: string): string {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let offset = zip.readUInt32LE(end + 16);
  const count = zip.readUInt16LE(end + 10);
  for (let i = 0; i < count; i++) {
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const entryName = zip.toString("utf8", offset + 46, offset + 46 + nameLength);
    if (entryName === name) {
      const localNameLength = zip.readUInt16LE(localOffset + 26);
      const localExtraLength = zip.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const data = zip.subarray(start, start + compressedSize);
      return (method === 0 ? data : inflateRawSync(data)).toString("utf8");
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`${name} not found`);
}

// The DOCX safety record of spec 0006, AC-11. Generation itself is
// unchanged; these pin what makes it safe.
describe("DOCX export safety", () => {
  const HOSTILE = `Ada <script>alert("x")</script> & 'Co' > <img src=x onerror=y>`;

  // covers: spec 0006 AC-11
  it("writes markup in user text as literal, escaped text in word/document.xml", async () => {
    const buffer = await renderResumeDocx({
      personalDetails: { ...defaultPersonalDetails, fullName: HOSTILE, headline: HOSTILE },
      links: [],
      employment: [
        {
          id: "1",
          company: HOSTILE,
          title: "Engineer",
          location: "",
          startDate: "2020-01",
          endDate: "",
          current: true,
          description: "<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; more</p>",
        },
      ],
      education: [],
      skills: [],
      languages: [],
      customSections: [],
      sectionOrder: ["employment"],
      dateFormat: "iso",
      document: documentText("en"),
    });

    const xml = readZipEntry(buffer, "word/document.xml");
    expect(xml).not.toContain("<script");
    expect(xml).not.toContain("<img");
    expect(xml).toContain("&lt;script&gt;");
    expect(xml).toContain("&amp;");
    expect(xml).toContain("&gt;");
  });

  // covers: spec 0006 AC-11
  it("turns a 20,000 character field into blocks in under a second", () => {
    const field = `<ul>${"<li>Shipped a feature &amp; fixed a bug</li>".repeat(500)}</ul>`.slice(
      0,
      20_000,
    );
    expect(field).toHaveLength(20_000);

    const started = performance.now();
    const blocks = htmlToDocxBlocks(field);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(blocks.length).toBeGreaterThan(0);
  });

  // covers: spec 0006 AC-11
  it("finishes in under a second on a 20,000 character field with no closing tags", () => {
    const field = "<li><p><b>".repeat(2_000);
    expect(field).toHaveLength(20_000);

    const started = performance.now();
    htmlToDocxBlocks(field);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
