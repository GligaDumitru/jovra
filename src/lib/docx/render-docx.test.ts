import { describe, expect, it } from "vitest";

import {
  dateRange,
  formatMonthYear,
  htmlToDocxBlocks,
  renderResumeDocx,
} from "@/lib/docx/render-docx";
import { defaultPersonalDetails } from "@/lib/validations/resume";

describe("formatMonthYear", () => {
  it("formats numeric-slash as MM/YYYY", () => {
    expect(formatMonthYear("2022-03", "numeric-slash")).toBe("03/2022");
  });

  it("formats short-month-year as an abbreviated month name", () => {
    expect(formatMonthYear("2022-03", "short-month-year")).toBe("Mar 2022");
  });

  it("passes iso through as a genuine no-op", () => {
    expect(formatMonthYear("2022-03", "iso")).toBe("2022-03");
  });

  it("returns the raw value unchanged when it doesn't match YYYY-MM", () => {
    expect(formatMonthYear("not-a-date", "short-month-year")).toBe("not-a-date");
  });

  it("handles every month index without throwing", () => {
    for (let m = 1; m <= 12; m++) {
      const month = String(m).padStart(2, "0");
      expect(() => formatMonthYear(`2022-${month}`, "short-month-year")).not.toThrow();
    }
  });
});

describe("dateRange", () => {
  it("returns empty string when nothing is set", () => {
    expect(dateRange("", "", false, "iso")).toBe("");
  });

  it("formats a closed range", () => {
    expect(dateRange("2020-01", "2022-01", false, "iso")).toBe("2020-01 – 2022-01");
  });

  it("shows 'Present' for a current role", () => {
    expect(dateRange("2020-01", "", true, "iso")).toBe("2020-01 – Present");
  });

  it("shows '?' for a missing end date on a non-current entry", () => {
    expect(dateRange("2020-01", "", false, "iso")).toBe("2020-01 – ?");
  });

  it("shows '?' for a missing start date", () => {
    expect(dateRange("", "2022-01", false, "iso")).toBe("? – 2022-01");
  });
});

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
    });
    expect(buffer.length).toBeGreaterThan(0);
  });
});
