import { describe, expect, it } from "vitest";

import { summarizeResumeForPrompt } from "@/lib/ai/summarize-resume";
import { defaultPersonalDetails } from "@/lib/validations/resume";

const basePersonalDetails = {
  ...defaultPersonalDetails,
  email: "a@b.com",
  phone: "+1 555",
  location: "NYC",
  dateOfBirth: "1990-01-01",
  maritalStatus: "single",
};

function summarize(overrides: Partial<Parameters<typeof summarizeResumeForPrompt>[0]> = {}) {
  return summarizeResumeForPrompt({
    personalDetails: basePersonalDetails,
    employment: [],
    education: [],
    skills: [],
    customSections: [],
    sectionOrder: [],
    ...overrides,
  });
}

describe("summarizeResumeForPrompt", () => {
  // Spec 0007, AC-9: the model gets the name and the resume content, never
  // the contact fields. A whole resume, links included, is handed in the
  // way a careless caller might, and none of the four values come out.
  it("leaves email, phone, location and links out of the prompt", () => {
    const wholeResume = {
      personalDetails: { ...basePersonalDetails, fullName: "Ada Lovelace" },
      links: [{ id: "1", label: "Site", url: "https://ada.example", type: "other" }],
      employment: [],
      education: [],
      skills: [],
      customSections: [],
      sectionOrder: [],
    } as Parameters<typeof summarizeResumeForPrompt>[0];

    const json = JSON.stringify(summarizeResumeForPrompt(wholeResume));

    for (const value of ["a@b.com", "+1 555", "NYC", "https://ada.example"]) {
      expect(json).not.toContain(value);
    }
    expect(json).toContain("Ada Lovelace");
    expect(json).not.toContain("contactLine");
  });

  it("excludes dateOfBirth and maritalStatus from the prompt (culturally-sensitive fields)", () => {
    const result = summarize();
    expect(JSON.stringify(result)).not.toContain("1990-01-01");
    expect(JSON.stringify(result)).not.toContain("single");
  });

  it("falls back to 'Your name' when fullName is empty", () => {
    expect(summarize().fullName).toBe("Your name");
  });

  it("skips filling in a section header when the array behind it is empty", () => {
    const result = summarize({ sectionOrder: ["employment", "skills"] });
    expect(result.sections).toEqual([]);
  });

  it("includes an Experience section with formatted date ranges", () => {
    const result = summarize({
      sectionOrder: ["employment"],
      employment: [
        {
          id: "1",
          company: "Acme",
          title: "Engineer",
          location: "",
          startDate: "2020-01",
          endDate: "2022-01",
          current: false,
          description: "Did stuff",
        },
      ],
    });
    expect(result.sections).toEqual([
      {
        title: "Experience",
        items: [{ title: "Engineer · Acme", meta: "2020-01 – 2022-01", description: "Did stuff" }],
      },
    ]);
  });

  it("formats a current role's end date as 'Present'", () => {
    const result = summarize({
      sectionOrder: ["employment"],
      employment: [
        {
          id: "1",
          company: "Acme",
          title: "Engineer",
          location: "",
          startDate: "2020-01",
          endDate: "",
          current: true,
          description: "",
        },
      ],
    });
    expect(result.sections[0]).toMatchObject({ items: [{ meta: "2020-01 – Present" }] });
  });

  it("falls back to 'Untitled role' when the title is blank", () => {
    const result = summarize({
      sectionOrder: ["employment"],
      employment: [
        {
          id: "1",
          company: "Acme",
          title: "",
          location: "",
          startDate: "",
          endDate: "",
          current: false,
          description: "",
        },
      ],
    });
    expect(result.sections[0]).toMatchObject({ items: [{ title: "Untitled role · Acme" }] });
  });

  it("renders skills as a flat joined text section, not a list", () => {
    const result = summarize({
      sectionOrder: ["skills"],
      skills: [
        { id: "1", name: "TypeScript", level: null },
        { id: "2", name: "Go", level: null },
      ],
    });
    expect(result.sections).toEqual([{ title: "Skills", text: "TypeScript · Go" }]);
  });

  it("includes a custom section only when it has items", () => {
    const result = summarize({
      sectionOrder: [],
      customSections: [
        { id: "cs1", title: "Awards", items: [] },
        {
          id: "cs2",
          title: "Certifications",
          items: [{ id: "i1", heading: "AWS", subheading: "", dateRange: "2023", description: "" }],
        },
      ],
    });
    // Neither is in sectionOrder, so both get appended (missingCustomKeys) —
    // only the one with real items actually renders.
    expect(result.sections).toHaveLength(1);
    expect(result.sections[0].title).toBe("Certifications");
  });

  it("appends a custom section not yet present in sectionOrder", () => {
    const result = summarize({
      sectionOrder: ["employment"],
      customSections: [
        {
          id: "cs1",
          title: "Volunteering",
          items: [
            { id: "i1", heading: "Food bank", subheading: "", dateRange: "", description: "" },
          ],
        },
      ],
    });
    expect(result.sections.map((s) => s.title)).toEqual(["Volunteering"]);
  });

  it("respects the given section order", () => {
    const result = summarize({
      sectionOrder: ["skills", "employment"],
      skills: [{ id: "1", name: "Go", level: null }],
      employment: [
        {
          id: "1",
          company: "Acme",
          title: "Eng",
          location: "",
          startDate: "",
          endDate: "",
          current: false,
          description: "",
        },
      ],
    });
    expect(result.sections.map((s) => s.title)).toEqual(["Skills", "Experience"]);
  });
});
