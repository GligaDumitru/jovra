import { describe, expect, it } from "vitest";

import { clampImportedResume } from "@/lib/resume/import-caps";
import type { ImportedResume } from "@/lib/validations/ai";
import { FIELD_MAX, HTML_FIELD_MAX, SECTION_CAPS } from "@/lib/validations/resume";

function imported(overrides: Partial<ImportedResume> = {}): ImportedResume {
  return {
    personalDetails: {
      fullName: "Ada Lovelace",
      headline: "Engineer",
      email: "ada@example.com",
      phone: "",
      location: "",
      summary: "",
      nationality: "",
    },
    links: [],
    employment: [],
    education: [],
    skills: [],
    languages: [],
    customSections: [],
    documentLanguage: null,
    ...overrides,
  };
}

const job = {
  company: "Acme",
  title: "Engineer",
  location: "",
  startDate: "2020-01",
  endDate: "",
  current: true,
  description: "<p>Built things.</p>",
};

describe("clampImportedResume", () => {
  it("returns clean data unchanged and reports nothing", () => {
    const input = imported({ employment: [job], skills: [{ name: "TypeScript" }] });
    // The detected language is not content: the caller reads it from the input.
    const { documentLanguage, ...content } = input;
    expect(documentLanguage).toBeNull();
    expect(clampImportedResume(input)).toEqual({ data: content, changed: [] });
  });

  it("trims every string without reporting it", () => {
    const { data, changed } = clampImportedResume(
      imported({
        personalDetails: { ...imported().personalDetails, fullName: "  Ada  " },
        skills: [{ name: " Go \n" }],
      }),
    );
    expect(data.personalDetails.fullName).toBe("Ada");
    expect(data.skills).toEqual([{ name: "Go" }]);
    expect(changed).toEqual([]);
  });

  it("runs links through the link rule and drops unsafe, empty and over long ones", () => {
    const { data, changed } = clampImportedResume(
      imported({
        links: [
          { label: "Evil", url: "javascript:alert(1)", type: "other" },
          { label: "Site", url: "example.com", type: "portfolio" },
          { label: "None", url: "  ", type: "other" },
          { label: "Long", url: `https://x.com/${"a".repeat(190)}`, type: "other" },
          { label: "Ok", url: "https://ok.com", type: "linkedin" },
        ],
      }),
    );
    expect(data.links).toEqual([
      { label: "Site", url: "https://example.com", type: "portfolio" },
      { label: "Ok", url: "https://ok.com", type: "linkedin" },
    ]);
    expect(changed).toEqual(["links.0.url", "links.1.url", "links.3.url"]);
  });

  it("keeps a URL of exactly 200 characters", () => {
    const url = `https://x.com/${"a".repeat(200 - 14)}`;
    expect(url).toHaveLength(FIELD_MAX.linkUrl);
    const { data } = clampImportedResume(imported({ links: [{ label: "", url, type: "other" }] }));
    expect(data.links).toHaveLength(1);
  });

  it("cuts each list to its section cap", () => {
    const { data, changed } = clampImportedResume(
      imported({
        links: Array.from({ length: 25 }, (_, i) => ({
          label: "",
          url: `https://x.com/${i}`,
          type: "other" as const,
        })),
        employment: Array.from({ length: 60 }, () => job),
        skills: Array.from({ length: 150 }, () => ({ name: "x" })),
        customSections: Array.from({ length: 25 }, () => ({
          title: "Awards",
          items: Array.from({ length: 70 }, () => ({
            heading: "h",
            subheading: "",
            dateRange: "",
            description: "",
          })),
        })),
      }),
    );
    expect(data.links).toHaveLength(SECTION_CAPS.links);
    expect(data.employment).toHaveLength(SECTION_CAPS.employment);
    expect(data.skills).toHaveLength(SECTION_CAPS.skills);
    expect(data.customSections).toHaveLength(SECTION_CAPS.customSections);
    expect(data.customSections[0].items).toHaveLength(SECTION_CAPS.customSectionItems);
    expect(changed).toEqual(
      expect.arrayContaining([
        "links",
        "employment",
        "skills",
        "customSections",
        "customSections.0.items",
      ]),
    );
  });

  it("cuts plain text fields to the manual save maximums", () => {
    const { data, changed } = clampImportedResume(
      imported({
        personalDetails: { ...imported().personalDetails, fullName: "a".repeat(500) },
        employment: [{ ...job, company: "c".repeat(161) }],
        links: [{ label: "l".repeat(61), url: "https://ok.com", type: "other" }],
      }),
    );
    expect(data.personalDetails.fullName).toHaveLength(FIELD_MAX.fullName);
    expect(data.employment[0].company).toHaveLength(FIELD_MAX.company);
    expect(data.links[0].label).toHaveLength(FIELD_MAX.linkLabel);
    expect(changed).toEqual(["personalDetails.fullName", "links.0.label", "employment.0.company"]);
  });

  // covers: AC-7 (education, skills and languages use the same maximums)
  it("cuts education, skill and language fields to the manual save maximums", () => {
    const { data, changed } = clampImportedResume(
      imported({
        education: [
          {
            school: "s".repeat(FIELD_MAX.school + 1),
            degree: "d".repeat(FIELD_MAX.degree + 1),
            field: "f".repeat(FIELD_MAX.field + 1),
            startDate: "1".repeat(FIELD_MAX.date + 1),
            endDate: "",
            current: false,
            description: "",
          },
        ],
        skills: [{ name: "k".repeat(FIELD_MAX.skillName + 1) }],
        languages: [{ name: "n".repeat(FIELD_MAX.languageName + 1) }],
      }),
    );

    expect(data.education[0].school).toHaveLength(FIELD_MAX.school);
    expect(data.education[0].degree).toHaveLength(FIELD_MAX.degree);
    expect(data.education[0].field).toHaveLength(FIELD_MAX.field);
    expect(data.education[0].startDate).toHaveLength(FIELD_MAX.date);
    expect(data.skills[0].name).toHaveLength(FIELD_MAX.skillName);
    expect(data.languages[0].name).toHaveLength(FIELD_MAX.languageName);
    expect(changed).toEqual([
      "education.0.school",
      "education.0.degree",
      "education.0.field",
      "education.0.startDate",
      "skills.0.name",
      "languages.0.name",
    ]);
  });

  // covers: AC-7 (a value exactly at its maximum is kept and not reported)
  it("keeps an education field of exactly its maximum without reporting it", () => {
    const school = "s".repeat(FIELD_MAX.school);
    const { data, changed } = clampImportedResume(
      imported({
        education: [
          {
            school,
            degree: "",
            field: "",
            startDate: "",
            endDate: "",
            current: false,
            description: "",
          },
        ],
      }),
    );

    expect(data.education[0].school).toBe(school);
    expect(changed).toEqual([]);
  });

  it.each([
    ["not an email", ""],
    [`${"a".repeat(250)}@b.co`, ""],
    ["ada@example.com", "ada@example.com"],
  ])("keeps email %j only when valid and short enough", (email, expected) => {
    const { data } = clampImportedResume(
      imported({ personalDetails: { ...imported().personalDetails, email } }),
    );
    expect(data.personalDetails.email).toBe(expected);
  });

  it("cuts the plain text summary to the HTML field cap", () => {
    const { data, changed } = clampImportedResume(
      imported({
        personalDetails: { ...imported().personalDetails, summary: "s".repeat(HTML_FIELD_MAX + 5) },
      }),
    );
    expect(data.personalDetails.summary).toHaveLength(HTML_FIELD_MAX);
    expect(changed).toEqual(["personalDetails.summary"]);
  });

  it("sanitizes descriptions and empties one still over the cap, never cutting it partway", () => {
    const huge = `<p>${"a".repeat(HTML_FIELD_MAX)}</p>`;
    const { data, changed } = clampImportedResume(
      imported({
        employment: [
          { ...job, description: '<p>ok</p><img src=x onerror="x">' },
          { ...job, description: huge },
        ],
      }),
    );
    expect(data.employment[0].description).toBe("<p>ok</p>");
    expect(data.employment[1].description).toBe("");
    expect(changed).toEqual(["employment.0.description", "employment.1.description"]);
  });

  it("never mutates its input", () => {
    const input = imported({ skills: [{ name: " x " }] });
    clampImportedResume(input);
    expect(input.skills[0].name).toBe(" x ");
  });
});
