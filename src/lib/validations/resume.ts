import { z } from "zod";

// Resume sections are draft/autosave state, not a gated submission — fields
// stay lenient (no "required") so saving mid-fill-out never blocks on an
// empty field the user hasn't gotten to yet. Format checks (email, url) still
// apply when a value is present.
export const personalDetailsSchema = z.object({
  fullName: z.string().trim().max(120, "Keep it under 120 characters"),
  headline: z.string().trim().max(160, "Keep it under 160 characters"),
  email: z.union([z.literal(""), z.email("Enter a valid email")]),
  phone: z.string().trim().max(40, "Keep it under 40 characters"),
  location: z.string().trim().max(120, "Keep it under 120 characters"),
  website: z.string().trim().max(200, "Keep it under 200 characters"),
  summary: z.string().trim().max(2000, "Keep it under 2000 characters"),
});

export type PersonalDetailsInput = z.infer<typeof personalDetailsSchema>;

export const defaultPersonalDetails: PersonalDetailsInput = {
  fullName: "",
  headline: "",
  email: "",
  phone: "",
  location: "",
  website: "",
  summary: "",
};

export const employmentEntrySchema = z.object({
  id: z.string(),
  company: z.string().trim().max(160, "Keep it under 160 characters"),
  title: z.string().trim().max(160, "Keep it under 160 characters"),
  location: z.string().trim().max(120, "Keep it under 120 characters"),
  startDate: z.string().trim().max(20),
  endDate: z.string().trim().max(20),
  current: z.boolean(),
  description: z.string().trim().max(2000, "Keep it under 2000 characters"),
});

export type EmploymentEntryInput = z.infer<typeof employmentEntrySchema>;

export const employmentSchema = z.array(employmentEntrySchema);

export const defaultEmploymentEntry: Omit<EmploymentEntryInput, "id"> = {
  company: "",
  title: "",
  location: "",
  startDate: "",
  endDate: "",
  current: false,
  description: "",
};

export const educationEntrySchema = z.object({
  id: z.string(),
  school: z.string().trim().max(160, "Keep it under 160 characters"),
  degree: z.string().trim().max(160, "Keep it under 160 characters"),
  field: z.string().trim().max(160, "Keep it under 160 characters"),
  startDate: z.string().trim().max(20),
  endDate: z.string().trim().max(20),
  description: z.string().trim().max(2000, "Keep it under 2000 characters"),
});

export type EducationEntryInput = z.infer<typeof educationEntrySchema>;

export const educationSchema = z.array(educationEntrySchema);

export const defaultEducationEntry: Omit<EducationEntryInput, "id"> = {
  school: "",
  degree: "",
  field: "",
  startDate: "",
  endDate: "",
  description: "",
};

export const skillEntrySchema = z.object({
  id: z.string(),
  name: z.string().trim().max(60, "Keep it under 60 characters"),
});

export type SkillEntryInput = z.infer<typeof skillEntrySchema>;

export const skillsSchema = z.array(skillEntrySchema);

export const customSectionItemSchema = z.object({
  id: z.string(),
  heading: z.string().trim().max(160, "Keep it under 160 characters"),
  subheading: z.string().trim().max(160, "Keep it under 160 characters"),
  dateRange: z.string().trim().max(60, "Keep it under 60 characters"),
  description: z.string().trim().max(2000, "Keep it under 2000 characters"),
});

export type CustomSectionItemInput = z.infer<typeof customSectionItemSchema>;

export const customSectionSchema = z.object({
  id: z.string(),
  title: z.string().trim().max(120, "Keep it under 120 characters"),
  items: z.array(customSectionItemSchema),
});

export type CustomSectionInput = z.infer<typeof customSectionSchema>;

export const customSectionsSchema = z.array(customSectionSchema);

export const defaultCustomSectionItem: Omit<CustomSectionItemInput, "id"> = {
  heading: "",
  subheading: "",
  dateRange: "",
  description: "",
};

export const TEMPLATE_IDS = ["minimal", "modern", "classic"] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];
export const templateIdSchema = z.enum(TEMPLATE_IDS);

export const BUILT_IN_SECTIONS = ["employment", "education", "skills"] as const;
export type BuiltInSection = (typeof BUILT_IN_SECTIONS)[number];

// Order entries are either a built-in section key or "custom:<sectionId>".
export const sectionOrderSchema = z.array(z.string());

export const defaultSectionOrder: string[] = ["employment", "education", "skills"];

export const COVER_LETTER_TEMPLATE_IDS = ["formal", "modern"] as const;
export type CoverLetterTemplateId = (typeof COVER_LETTER_TEMPLATE_IDS)[number];
export const coverLetterTemplateIdSchema = z.enum(COVER_LETTER_TEMPLATE_IDS);

export const coverLetterSchema = z.object({
  templateId: coverLetterTemplateIdSchema,
  body: z.string().max(20000, "Keep it under 20,000 characters"),
});

export type CoverLetterInput = z.infer<typeof coverLetterSchema>;

export const defaultCoverLetter: CoverLetterInput = {
  templateId: "formal",
  body: "",
};
