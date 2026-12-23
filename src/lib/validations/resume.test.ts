import { describe, expect, it } from "vitest";

import {
  DEFAULT_RESUME_NAME,
  HTML_FIELD_MAX,
  LINE_HEIGHT_MAX,
  LINE_HEIGHT_MIN,
  PAGE_MARGIN_MAX,
  PAGE_MARGIN_MIN,
  PROFICIENCY_LEVEL_MAX,
  PROFICIENCY_LEVEL_MIN,
  SPACING_PT_MAX,
  SPACING_PT_MIN,
  accentColorSchema,
  coverLetterSchema,
  customSectionSchema,
  defaultCoverLetter,
  defaultCustomSectionItem,
  defaultEducationEntry,
  defaultEmploymentEntry,
  defaultLayoutSettings,
  defaultLinkEntry,
  defaultPersonalDetails,
  defaultTextSettings,
  educationEntrySchema,
  employmentEntrySchema,
  findOverCapHtmlField,
  languageEntrySchema,
  layoutSettingsSchema,
  linkEntrySchema,
  onboardingResumeParamsSchema,
  onboardingResumeSchema,
  personalDetailsSchema,
  proficiencyLevelSchema,
  resumeNameSchema,
  skillEntrySchema,
  templateIdSchema,
  textSettingsSchema,
} from "@/lib/validations/resume";

describe("personalDetailsSchema", () => {
  it("accepts the module's own default object", () => {
    expect(personalDetailsSchema.safeParse(defaultPersonalDetails).success).toBe(true);
  });

  it("accepts an empty string for email (not required)", () => {
    const result = personalDetailsSchema.safeParse({ ...defaultPersonalDetails, email: "" });
    expect(result.success).toBe(true);
  });

  it("rejects a malformed email when one is provided", () => {
    const result = personalDetailsSchema.safeParse({
      ...defaultPersonalDetails,
      email: "not-an-email",
    });
    expect(result.success).toBe(false);
  });

  it("accepts a valid email", () => {
    const result = personalDetailsSchema.safeParse({
      ...defaultPersonalDetails,
      email: "a@b.com",
    });
    expect(result.success).toBe(true);
  });

  it("accepts every listed target locale plus the empty/unset value", () => {
    for (const locale of ["", "US", "UK", "CA", "DE", "AT", "CH", "FR"]) {
      const result = personalDetailsSchema.safeParse({ ...defaultPersonalDetails, locale });
      expect(result.success).toBe(true);
    }
  });

  it("rejects a locale outside the target list", () => {
    const result = personalDetailsSchema.safeParse({ ...defaultPersonalDetails, locale: "JP" });
    expect(result.success).toBe(false);
  });

  it("rejects a full name over 120 characters", () => {
    const result = personalDetailsSchema.safeParse({
      ...defaultPersonalDetails,
      fullName: "a".repeat(121),
    });
    expect(result.success).toBe(false);
  });

  it("trims a full name with surrounding whitespace", () => {
    const result = personalDetailsSchema.safeParse({
      ...defaultPersonalDetails,
      fullName: "  Ana  ",
    });
    expect(result.success && result.data.fullName).toBe("Ana");
  });

  it("accepts a real photo object", () => {
    const result = personalDetailsSchema.safeParse({
      ...defaultPersonalDetails,
      photo: {
        url: "https://store.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
        pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
      },
    });
    expect(result.success).toBe(true);
  });

  // The photo URL is fetched server-side during PDF export, so the schema
  // only accepts the Blob-store shape uploadPhotoAction produces — a bare
  // z.url() here was the SSRF's entry point.
  it("rejects a photo URL pointing anywhere but the blob store", () => {
    const result = personalDetailsSchema.safeParse({
      ...defaultPersonalDetails,
      photo: {
        url: "http://169.254.169.254/latest/meta-data/",
        pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
      },
    });
    expect(result.success).toBe(false);
  });

  it("rejects a photo pathname outside the resume-photos namespace", () => {
    const result = personalDetailsSchema.safeParse({
      ...defaultPersonalDetails,
      photo: {
        url: "https://store.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
        pathname: "../../someone-elses-blob.jpg",
      },
    });
    expect(result.success).toBe(false);
  });

  it("rejects a photo object with an invalid url", () => {
    const result = personalDetailsSchema.safeParse({
      ...defaultPersonalDetails,
      photo: { url: "not-a-url", pathname: "a.jpg" },
    });
    expect(result.success).toBe(false);
  });
});

describe("linkEntrySchema", () => {
  it("accepts the module's own default entry (with an id)", () => {
    const result = linkEntrySchema.safeParse({ id: "1", ...defaultLinkEntry });
    expect(result.success).toBe(true);
  });

  it("auto-prefixes a bare domain with https://", () => {
    const result = linkEntrySchema.safeParse({
      id: "1",
      label: "",
      url: "example.com",
      type: "other",
    });
    expect(result.success && result.data.url).toBe("https://example.com");
  });

  it("leaves an already-schemed http url untouched", () => {
    const result = linkEntrySchema.safeParse({
      id: "1",
      label: "",
      url: "http://example.com",
      type: "other",
    });
    expect(result.success && result.data.url).toBe("http://example.com");
  });

  it("leaves an already-schemed https url untouched", () => {
    const result = linkEntrySchema.safeParse({
      id: "1",
      label: "",
      url: "https://example.com",
      type: "linkedin",
    });
    expect(result.success && result.data.url).toBe("https://example.com");
  });

  it("leaves an empty url empty rather than prefixing it", () => {
    const result = linkEntrySchema.safeParse({ id: "1", label: "", url: "", type: "other" });
    expect(result.success && result.data.url).toBe("");
  });

  it("rejects an unknown link type", () => {
    const result = linkEntrySchema.safeParse({
      id: "1",
      label: "",
      url: "example.com",
      type: "twitter",
    });
    expect(result.success).toBe(false);
  });
});

describe("employmentEntrySchema", () => {
  it("accepts the module's own default entry (with an id)", () => {
    expect(employmentEntrySchema.safeParse({ id: "1", ...defaultEmploymentEntry }).success).toBe(
      true,
    );
  });

  it("rejects an end date before the start date", () => {
    const result = employmentEntrySchema.safeParse({
      id: "1",
      ...defaultEmploymentEntry,
      startDate: "2023-06",
      endDate: "2023-01",
    });
    expect(result.success).toBe(false);
  });

  it("accepts an end date equal to the start date", () => {
    const result = employmentEntrySchema.safeParse({
      id: "1",
      ...defaultEmploymentEntry,
      startDate: "2023-06",
      endDate: "2023-06",
    });
    expect(result.success).toBe(true);
  });

  it("accepts an end date after the start date", () => {
    const result = employmentEntrySchema.safeParse({
      id: "1",
      ...defaultEmploymentEntry,
      startDate: "2023-01",
      endDate: "2023-06",
    });
    expect(result.success).toBe(true);
  });

  it("ignores the end date entirely when 'current' is true, even if it looks earlier", () => {
    const result = employmentEntrySchema.safeParse({
      id: "1",
      ...defaultEmploymentEntry,
      current: true,
      startDate: "2023-06",
      endDate: "2020-01",
    });
    expect(result.success).toBe(true);
  });

  it("doesn't reject when the start date is blank", () => {
    const result = employmentEntrySchema.safeParse({
      id: "1",
      ...defaultEmploymentEntry,
      startDate: "",
      endDate: "2020-01",
    });
    expect(result.success).toBe(true);
  });
});

describe("educationEntrySchema", () => {
  it("accepts the module's own default entry (with an id)", () => {
    expect(educationEntrySchema.safeParse({ id: "1", ...defaultEducationEntry }).success).toBe(
      true,
    );
  });

  it("rejects an end date before the start date, same as employment", () => {
    const result = educationEntrySchema.safeParse({
      id: "1",
      ...defaultEducationEntry,
      startDate: "2023-06",
      endDate: "2023-01",
    });
    expect(result.success).toBe(false);
  });
});

describe("proficiencyLevelSchema", () => {
  it("accepts null", () => {
    expect(proficiencyLevelSchema.safeParse(null).success).toBe(true);
  });

  it("accepts undefined (an entry saved before this field existed)", () => {
    expect(proficiencyLevelSchema.safeParse(undefined).success).toBe(true);
  });

  it("accepts the min and max bounds", () => {
    expect(proficiencyLevelSchema.safeParse(PROFICIENCY_LEVEL_MIN).success).toBe(true);
    expect(proficiencyLevelSchema.safeParse(PROFICIENCY_LEVEL_MAX).success).toBe(true);
  });

  it("rejects a value below the minimum", () => {
    expect(proficiencyLevelSchema.safeParse(PROFICIENCY_LEVEL_MIN - 1).success).toBe(false);
  });

  it("rejects a value above the maximum", () => {
    expect(proficiencyLevelSchema.safeParse(PROFICIENCY_LEVEL_MAX + 1).success).toBe(false);
  });

  it("rejects a non-integer value", () => {
    expect(proficiencyLevelSchema.safeParse(2.5).success).toBe(false);
  });
});

describe("skillEntrySchema / languageEntrySchema", () => {
  it("accepts a skill with no level", () => {
    expect(skillEntrySchema.safeParse({ id: "1", name: "TypeScript", level: null }).success).toBe(
      true,
    );
  });

  it("accepts a language with a level", () => {
    expect(languageEntrySchema.safeParse({ id: "1", name: "Spanish", level: 3 }).success).toBe(
      true,
    );
  });

  it("rejects a skill name over 60 characters", () => {
    expect(skillEntrySchema.safeParse({ id: "1", name: "a".repeat(61), level: null }).success).toBe(
      false,
    );
  });
});

describe("customSectionSchema", () => {
  it("accepts a section with a default item", () => {
    const result = customSectionSchema.safeParse({
      id: "1",
      title: "Certifications",
      items: [{ id: "a", ...defaultCustomSectionItem }],
    });
    expect(result.success).toBe(true);
  });

  it("accepts an empty items array", () => {
    expect(customSectionSchema.safeParse({ id: "1", title: "x", items: [] }).success).toBe(true);
  });
});

describe("accentColorSchema", () => {
  it("accepts null (use the template's own default)", () => {
    expect(accentColorSchema.safeParse(null).success).toBe(true);
  });

  it("accepts a valid 6-digit hex color", () => {
    expect(accentColorSchema.safeParse("#2563eb").success).toBe(true);
  });

  it("accepts uppercase hex digits", () => {
    expect(accentColorSchema.safeParse("#2563EB").success).toBe(true);
  });

  it("rejects a 3-digit shorthand hex color", () => {
    expect(accentColorSchema.safeParse("#fff").success).toBe(false);
  });

  it("rejects a non-hex string", () => {
    expect(accentColorSchema.safeParse("blue").success).toBe(false);
  });

  it("rejects a hex color missing the # prefix", () => {
    expect(accentColorSchema.safeParse("2563eb").success).toBe(false);
  });
});

describe("textSettingsSchema", () => {
  it("accepts the module's own default (everything null)", () => {
    expect(textSettingsSchema.safeParse(defaultTextSettings).success).toBe(true);
  });

  it("accepts a fully specified value", () => {
    expect(
      textSettingsSchema.safeParse({ fontFamily: "inter", lineHeight: 120, fontSize: "m" }).success,
    ).toBe(true);
  });

  it("rejects a line height below the minimum", () => {
    expect(
      textSettingsSchema.safeParse({
        fontFamily: null,
        lineHeight: LINE_HEIGHT_MIN - 1,
        fontSize: null,
      }).success,
    ).toBe(false);
  });

  it("rejects a line height above the maximum", () => {
    expect(
      textSettingsSchema.safeParse({
        fontFamily: null,
        lineHeight: LINE_HEIGHT_MAX + 1,
        fontSize: null,
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown font id", () => {
    expect(
      textSettingsSchema.safeParse({ fontFamily: "comic-sans", lineHeight: null, fontSize: null })
        .success,
    ).toBe(false);
  });
});

describe("layoutSettingsSchema", () => {
  it("accepts the module's own default (everything null)", () => {
    expect(layoutSettingsSchema.safeParse(defaultLayoutSettings).success).toBe(true);
  });

  it("accepts margins at the documented bounds", () => {
    const result = layoutSettingsSchema.safeParse({
      ...defaultLayoutSettings,
      marginTopBottom: PAGE_MARGIN_MIN,
      marginLeftRight: PAGE_MARGIN_MAX,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a margin outside the bounds", () => {
    const result = layoutSettingsSchema.safeParse({
      ...defaultLayoutSettings,
      marginTopBottom: PAGE_MARGIN_MAX + 1,
    });
    expect(result.success).toBe(false);
  });

  it("accepts spacing values at the documented bounds", () => {
    const result = layoutSettingsSchema.safeParse({
      ...defaultLayoutSettings,
      sectionGap: SPACING_PT_MIN,
      titleGap: SPACING_PT_MAX,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a negative spacing value", () => {
    const result = layoutSettingsSchema.safeParse({
      ...defaultLayoutSettings,
      entryGap: SPACING_PT_MIN - 1,
    });
    expect(result.success).toBe(false);
  });

  it("rejects an unknown page format", () => {
    const result = layoutSettingsSchema.safeParse({ ...defaultLayoutSettings, pageFormat: "a3" });
    expect(result.success).toBe(false);
  });
});

describe("resumeNameSchema", () => {
  it("accepts the default resume name", () => {
    expect(resumeNameSchema.safeParse(DEFAULT_RESUME_NAME).success).toBe(true);
  });

  it("rejects an empty name", () => {
    expect(resumeNameSchema.safeParse("").success).toBe(false);
  });

  it("rejects a name that's only whitespace", () => {
    expect(resumeNameSchema.safeParse("   ").success).toBe(false);
  });

  it("rejects a name over 120 characters", () => {
    expect(resumeNameSchema.safeParse("a".repeat(121)).success).toBe(false);
  });

  it("trims surrounding whitespace", () => {
    const result = resumeNameSchema.safeParse("  My Resume  ");
    expect(result.success && result.data).toBe("My Resume");
  });
});

describe("templateIdSchema", () => {
  it("accepts every known template id", () => {
    for (const id of ["minimal", "modern", "classic", "essential", "professional"]) {
      expect(templateIdSchema.safeParse(id).success).toBe(true);
    }
  });

  it("rejects an unknown template id", () => {
    expect(templateIdSchema.safeParse("fancy").success).toBe(false);
  });
});

describe("coverLetterSchema", () => {
  it("accepts the module's own default", () => {
    expect(coverLetterSchema.safeParse(defaultCoverLetter).success).toBe(true);
  });

  // Capped on the server only (findOverCapHtmlField), so the form never
  // blocks on the body's length (spec 0004, AC-4).
  it("accepts a body over 20,000 characters", () => {
    const result = coverLetterSchema.safeParse({
      templateId: "formal",
      body: "a".repeat(20001),
    });
    expect(result.success).toBe(true);
  });

  it("rejects an unknown template id", () => {
    const result = coverLetterSchema.safeParse({ templateId: "fancy", body: "" });
    expect(result.success).toBe(false);
  });
});

describe("onboardingResumeSchema", () => {
  it("accepts the handoff the onboarding wizard produces", () => {
    expect(
      onboardingResumeSchema.safeParse({
        templateId: "minimal",
        fullName: "Ada Lovelace",
        email: "ada@example.com",
      }).success,
    ).toBe(true);
  });

  it("accepts an empty email, which is what an unanswered step sends", () => {
    expect(
      onboardingResumeSchema.safeParse({ templateId: "minimal", fullName: "", email: "" }).success,
    ).toBe(true);
  });

  it("rejects a name over 120 characters and a malformed email", () => {
    expect(
      onboardingResumeSchema.safeParse({
        templateId: "minimal",
        fullName: "a".repeat(121),
        email: "",
      }).success,
    ).toBe(false);
    expect(
      onboardingResumeSchema.safeParse({
        templateId: "minimal",
        fullName: "",
        email: "not-an-email",
      }).success,
    ).toBe(false);
  });
});

// /builder/new/finish reads these from the query string and creates a
// resume from them, so each field has to degrade to its empty value rather
// than fail the parse and strand someone mid-signup — while still refusing
// to store a value no other write path would accept.
describe("onboardingResumeParamsSchema", () => {
  it("passes a well-formed handoff through unchanged", () => {
    expect(
      onboardingResumeParamsSchema.parse({
        templateId: "modern",
        fullName: "Ada Lovelace",
        email: "ada@example.com",
      }),
    ).toEqual({ templateId: "modern", fullName: "Ada Lovelace", email: "ada@example.com" });
  });

  it("drops a name longer than the 120 characters every other write path caps", () => {
    expect(onboardingResumeParamsSchema.parse({ fullName: "a".repeat(121) }).fullName).toBe("");
  });

  it("keeps a name of exactly 120 characters", () => {
    const name = "a".repeat(120);
    expect(onboardingResumeParamsSchema.parse({ fullName: name }).fullName).toBe(name);
  });

  it("drops a malformed email", () => {
    expect(onboardingResumeParamsSchema.parse({ email: "not-an-email" }).email).toBe("");
  });

  it("falls back to the minimal template for an unknown or missing template", () => {
    expect(onboardingResumeParamsSchema.parse({ templateId: "../../etc/passwd" }).templateId).toBe(
      "minimal",
    );
    expect(onboardingResumeParamsSchema.parse({}).templateId).toBe("minimal");
  });

  it("degrades every field at once rather than throwing", () => {
    expect(
      onboardingResumeParamsSchema.parse({
        templateId: "fancy",
        fullName: "a".repeat(500),
        email: "also-not-an-email",
      }),
    ).toEqual({ templateId: "minimal", fullName: "", email: "" });
  });

  it("degrades non-string input, which query parsing can also produce", () => {
    expect(
      onboardingResumeParamsSchema.parse({
        templateId: ["minimal", "modern"],
        fullName: { $ne: null },
        email: 7,
      }),
    ).toEqual({ templateId: "minimal", fullName: "", email: "" });
  });
});

describe("findOverCapHtmlField", () => {
  const over = "a".repeat(HTML_FIELD_MAX + 1);
  const at = "a".repeat(HTML_FIELD_MAX);

  it("returns null when every HTML field is within the cap", () => {
    expect(findOverCapHtmlField([{ description: at }, { description: "" }])).toBeNull();
    expect(findOverCapHtmlField({ templateId: "formal", body: at })).toBeNull();
  });

  it("finds an over cap description in a list, a single entry and a cover letter", () => {
    expect(findOverCapHtmlField([{ description: "x" }, { description: over }])).toBe(
      "1.description",
    );
    expect(findOverCapHtmlField({ id: "e1", description: over })).toBe("description");
    expect(findOverCapHtmlField({ templateId: "formal", body: over })).toBe("body");
  });

  it("looks inside custom section items", () => {
    expect(
      findOverCapHtmlField([
        { id: "c1", items: [] },
        { id: "c2", items: [{}, { description: over }] },
      ]),
    ).toBe("1.items.1.description");
  });

  it("ignores fields that are not HTML, and values that are not strings", () => {
    expect(findOverCapHtmlField([{ company: over, description: 5 }])).toBeNull();
    expect(findOverCapHtmlField(null)).toBeNull();
    expect(findOverCapHtmlField("text")).toBeNull();
  });
});

// Spec 0011, AC-7: employment and education share one end date check, with
// the same message on the same field.
describe.each([
  ["employment", employmentEntrySchema, defaultEmploymentEntry],
  ["education", educationEntrySchema, defaultEducationEntry],
] as const)("the shared end date check on %s", (_, schema, defaults) => {
  it("names endDate with the one message", () => {
    const result = schema.safeParse({
      id: "1",
      ...defaults,
      startDate: "2023-06",
      endDate: "2023-01",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ["endDate"],
        message: "End date can't be before the start date",
      }),
    ]);
  });

  it("passes a current entry, a blank date, and an end on or after the start", () => {
    for (const dates of [
      { current: true, startDate: "2023-06", endDate: "2020-01" },
      { startDate: "", endDate: "2020-01" },
      { startDate: "2023-06", endDate: "" },
      { startDate: "2023-06", endDate: "2023-06" },
      { startDate: "2023-01", endDate: "2023-06" },
    ]) {
      expect(schema.safeParse({ id: "1", ...defaults, ...dates }).success).toBe(true);
    }
  });
});
