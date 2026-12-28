import { z } from "zod";

import { SUPPORTED_LOCALES } from "@/i18n/locales";
import { validationMessage } from "@/lib/i18n/field-error";
import { isTrustedPhotoPathname, isTrustedPhotoUrl } from "@/lib/photo/photo-url";
import { entryIdSchema } from "@/lib/validations/ids";

// Resume sections are draft/autosave state, not a gated submission —
// fields stay lenient (no "required") so saving mid-fill-out never
// blocks on an empty field the user hasn't gotten to yet.
//
// Prose fields are deliberately NOT length-capped in Zod — a resume
// builder whose only real competitor is an unconstrained Word document
// shouldn't be stricter than Word. SOFT_TEXT_LIMIT is a display-only
// counter figure; it never rejects a save.
export const SOFT_TEXT_LIMIT = 2000;

// The one hard bound on a stored HTML field (description, cover letter
// body): ten times the soft counter, so no real resume reaches it. Checked
// on the server only, never in these shared schemas, so the browser form
// never blocks; the save actions call findOverCapHtmlField after a parse
// (spec 0004, AC-4). It keeps the sanitizer, the DOCX converter and the
// document size from being pushed with a megabyte of markup.
export const HTML_FIELD_MAX = 20_000;

const HTML_FIELD_KEYS = ["description", "body"] as const;

export function isHtmlFieldKey(key: string): boolean {
  return (HTML_FIELD_KEYS as readonly string[]).includes(key);
}

// The first stored HTML field in a parsed save payload (a section list, a
// single entry, a custom section list or a cover letter) that is longer
// than HTML_FIELD_MAX, as a path like `2.description` or
// `0.items.3.description`, or null when none is. The path is for the
// refusal only, never shown to the user.
export function findOverCapHtmlField(data: unknown, path = ""): string | null {
  if (Array.isArray(data)) {
    for (const [index, item] of data.entries()) {
      const found = findOverCapHtmlField(item, `${path}${index}.`);
      if (found) {
        return found;
      }
    }
    return null;
  }
  if (data === null || typeof data !== "object") {
    return null;
  }
  const entry = data as Record<string, unknown>;
  for (const key of HTML_FIELD_KEYS) {
    const value = entry[key];
    if (typeof value === "string" && value.length > HTML_FIELD_MAX) {
      return `${path}${key}`;
    }
  }
  return Array.isArray(entry.items) ? findOverCapHtmlField(entry.items, `${path}items.`) : null;
}

// How many entries each list in a resume can hold. Prose stays uncapped
// (see above), but the number of entries is bounded: every save rewrites
// the whole list, and without a ceiling one request could store tens of
// thousands of entries. Each cap sits well above what a real resume
// needs; the index script (scripts/db/resume-indexes.ts) reports the
// largest live count per section so a cap is never set below real data.
export const SECTION_CAPS = {
  links: 20,
  employment: 50,
  education: 50,
  skills: 100,
  languages: 30,
  customSections: 20,
  customSectionItems: 50,
  sectionOrder: 30,
} as const;

// Every plain text field's maximum, in one place, so the import clamp
// (src/lib/resume/import-caps.ts) cuts to exactly what a manual save
// allows. Spec 0005, AC-7.
export const FIELD_MAX = {
  fullName: 120,
  headline: 160,
  phone: 40,
  phoneCountry: 2,
  location: 120,
  dateOfBirth: 40,
  maritalStatus: 40,
  nationality: 80,
  linkLabel: 60,
  linkUrl: 200,
  company: 160,
  jobTitle: 160,
  date: 20,
  school: 160,
  degree: 160,
  field: 160,
  skillName: 60,
  languageName: 60,
  itemHeading: 160,
  itemSubheading: 160,
  dateRange: 60,
  sectionTitle: 120,
  resumeName: 120,
} as const;

// A trimmed string with a maximum and the builder's usual message, as a
// `Validation` catalog key (spec 0012, AC-7).
function textMax(max: number) {
  return z.string().trim().max(max, validationMessage("textMax", max));
}

// Kept small and explicit rather than a full ISO country list, since
// only these actually drive a different visibility default. "" means
// "not set" and defaults hidden, same as any locale not in this list.
export const TARGET_LOCALES = ["US", "UK", "CA", "DE", "AT", "CH", "FR"] as const;
export type TargetLocale = (typeof TARGET_LOCALES)[number];
const targetLocaleSchema = z.union([z.literal(""), z.enum(TARGET_LOCALES)]);

// A real Vercel Blob asset, not just a bare URL — `pathname` (the blob's
// storage key) alongside `url` is what lets replace/remove actually
// delete the previous blob instead of leaking orphaned files. Nullable
// as a whole object, so "no photo" is one state, not two.
//
// Both fields are checked against the shape uploadPhotoAction actually
// produces, not just parsed as a URL and a string. A bare z.url() here
// let any origin through, and the PDF export fetches this URL server-side
// — see lib/photo/photo-url.ts for why that is a server-side request
// forgery, and del() on an arbitrary pathname an arbitrary deletion.
const photoSchema = z
  .object({
    url: z.url().refine(isTrustedPhotoUrl, "Not a Jovra photo URL"),
    pathname: z.string().refine(isTrustedPhotoPathname, "Not a Jovra photo path"),
  })
  .nullable();

export type PhotoInput = z.infer<typeof photoSchema>;

export const personalDetailsSchema = z.object({
  fullName: textMax(FIELD_MAX.fullName),
  headline: textMax(FIELD_MAX.headline),
  email: z.union([z.literal(""), z.email(validationMessage("invalidEmail"))]),
  // `phone` stays the single flat string every consumer reads.
  // `phoneCountry` (ISO 3166-1 alpha-2) exists only so PhoneInput can
  // re-select the right dial code on reload — reverse-parsing it back
  // out of the stored string would be far more fragile.
  phone: textMax(FIELD_MAX.phone),
  phoneCountry: z.string().max(FIELD_MAX.phoneCountry),
  location: textMax(FIELD_MAX.location),
  summary: z.string().trim(),
  locale: targetLocaleSchema,
  dateOfBirth: textMax(FIELD_MAX.dateOfBirth),
  showDateOfBirth: z.boolean(),
  maritalStatus: textMax(FIELD_MAX.maritalStatus),
  showMaritalStatus: z.boolean(),
  // Separate from `locale` (which market's hiring norms they're
  // targeting) — nationality is the candidate's own identity.
  nationality: textMax(FIELD_MAX.nationality),
  // Set/cleared by uploadPhotoAction/removePhotoAction directly, never
  // by the regular personal-details autosave path.
  photo: photoSchema,
  // Independent of whether `photo` itself is set, so a photo uploaded
  // for one target locale can be hidden without deleting it.
  showPhoto: z.boolean(),
});

export type PersonalDetailsInput = z.infer<typeof personalDetailsSchema>;

export const defaultPersonalDetails: PersonalDetailsInput = {
  fullName: "",
  headline: "",
  email: "",
  phone: "",
  phoneCountry: "",
  location: "",
  summary: "",
  locale: "",
  dateOfBirth: "",
  showDateOfBirth: false,
  maritalStatus: "",
  showMaritalStatus: false,
  nationality: "",
  photo: null,
  showPhoto: false,
};

// Auto-prefixes a missing scheme rather than rejecting the input — a link
// that's dead/unclickable is worse than one that got silently corrected.
function withHttpsPrefix(value: string) {
  return value && !/^https?:\/\//i.test(value) ? `https://${value}` : value;
}

// Every ASCII control character and the space. Browsers drop tabs and
// newlines inside a URL, so "java\tscript:" still runs as script; the
// probe removes them all before looking at the scheme.
const CONTROL_OR_SPACE = /[\u0000- \u007f]/g;
const WEB_SCHEME = /^https?:\/\//i;
// `host:port` (example.com:8080, localhost:3000) has no scheme of its own,
// even though it looks like one. The host needs a dot or must be
// `localhost`, so `tel:123` is still a scheme and gets dropped (the
// engineer's call on 2026-12-15, where spec 0005's AC-6 wording and its
// AC-15 table disagreed).
const HOST_AND_PORT = /^(?:localhost|[a-z0-9-]*\.[a-z0-9.-]*):\d+(?:$|[/?#])/i;
const ANY_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

// The one link rule for a stored or imported link (spec 0005, AC-6): web
// links pass, a link with no scheme gets `https://`, and anything else
// (`javascript:`, `data:`, `vbscript:`, also `mailto:` and `tel:`, which a
// typed link cannot hold either) returns null, so the caller drops it. An
// empty value stays empty. Used on import, on every read and by the scan.
export function safeLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "";
  }
  const probe = trimmed.replace(CONTROL_OR_SPACE, "");
  if (WEB_SCHEME.test(probe)) {
    return trimmed;
  }
  if (!HOST_AND_PORT.test(probe) && ANY_SCHEME.test(probe)) {
    return null;
  }
  return `https://${trimmed}`;
}

export const LINK_TYPES = ["linkedin", "portfolio", "other"] as const;
const linkTypeSchema = z.enum(LINK_TYPES);

export const linkEntrySchema = z.object({
  id: entryIdSchema,
  label: textMax(FIELD_MAX.linkLabel),
  url: textMax(FIELD_MAX.linkUrl).transform(withHttpsPrefix),
  type: linkTypeSchema,
});

export type LinkEntryInput = z.infer<typeof linkEntrySchema>;

export const linksSchema = z.array(linkEntrySchema).max(SECTION_CAPS.links);

export const defaultLinkEntry: Omit<LinkEntryInput, "id"> = {
  label: "",
  url: "",
  type: "other",
};

// The "end date not before start date" check employment and education share
// (spec 0011, AC-7). Month inputs (YYYY-MM) sort lexicographically, so plain
// string comparison works. Blocking, not a warning: an end date before the
// start date can only ever be a mistake.
function endAfterStart(entry: { current: boolean; startDate: string; endDate: string }) {
  return entry.current || !entry.startDate || !entry.endDate || entry.endDate >= entry.startDate;
}
const endAfterStartError = {
  message: validationMessage("endBeforeStart"),
  path: ["endDate"],
};

export const employmentEntrySchema = z
  .object({
    id: entryIdSchema,
    company: textMax(FIELD_MAX.company),
    title: textMax(FIELD_MAX.jobTitle),
    location: textMax(FIELD_MAX.location),
    startDate: z.string().trim().max(FIELD_MAX.date),
    endDate: z.string().trim().max(FIELD_MAX.date),
    current: z.boolean(),
    description: z.string().trim(),
  })
  .refine(endAfterStart, endAfterStartError);

export type EmploymentEntryInput = z.infer<typeof employmentEntrySchema>;

export const employmentSchema = z.array(employmentEntrySchema).max(SECTION_CAPS.employment);

export const defaultEmploymentEntry: Omit<EmploymentEntryInput, "id"> = {
  company: "",
  title: "",
  location: "",
  startDate: "",
  endDate: "",
  current: false,
  description: "",
};

export const educationEntrySchema = z
  .object({
    id: entryIdSchema,
    school: textMax(FIELD_MAX.school),
    degree: textMax(FIELD_MAX.degree),
    field: textMax(FIELD_MAX.field),
    startDate: z.string().trim().max(FIELD_MAX.date),
    endDate: z.string().trim().max(FIELD_MAX.date),
    current: z.boolean(),
    description: z.string().trim(),
  })
  .refine(endAfterStart, endAfterStartError);

export type EducationEntryInput = z.infer<typeof educationEntrySchema>;

export const educationSchema = z.array(educationEntrySchema).max(SECTION_CAPS.education);

export const defaultEducationEntry: Omit<EducationEntryInput, "id"> = {
  school: "",
  degree: "",
  field: "",
  startDate: "",
  endDate: "",
  current: false,
  description: "",
};

// Proficiency level, for the Essential template's skill/language bars —
// nullable so every other template keeps rendering with no bar. Also
// `.optional()` so a skill entry saved before this field existed (the
// key genuinely missing, not `null`) still validates.
export const PROFICIENCY_LEVEL_MIN = 1;
export const PROFICIENCY_LEVEL_MAX = 5;
export const proficiencyLevelSchema = z
  .number()
  .int()
  .min(PROFICIENCY_LEVEL_MIN)
  .max(PROFICIENCY_LEVEL_MAX)
  .nullable()
  .optional();

export const skillEntrySchema = z.object({
  id: entryIdSchema,
  name: textMax(FIELD_MAX.skillName),
  level: proficiencyLevelSchema,
});

export type SkillEntryInput = z.infer<typeof skillEntrySchema>;

export const skillsSchema = z.array(skillEntrySchema).max(SECTION_CAPS.skills);

export const languageEntrySchema = z.object({
  id: entryIdSchema,
  name: textMax(FIELD_MAX.languageName),
  level: proficiencyLevelSchema,
});

export type LanguageEntryInput = z.infer<typeof languageEntrySchema>;

export const languagesSchema = z.array(languageEntrySchema).max(SECTION_CAPS.languages);

export const customSectionItemSchema = z.object({
  id: entryIdSchema,
  heading: textMax(FIELD_MAX.itemHeading),
  subheading: textMax(FIELD_MAX.itemSubheading),
  dateRange: textMax(FIELD_MAX.dateRange),
  description: z.string().trim(),
});

export type CustomSectionItemInput = z.infer<typeof customSectionItemSchema>;

export const customSectionSchema = z.object({
  id: entryIdSchema,
  title: textMax(FIELD_MAX.sectionTitle),
  items: z.array(customSectionItemSchema).max(SECTION_CAPS.customSectionItems),
});

export type CustomSectionInput = z.infer<typeof customSectionSchema>;

export const customSectionsSchema = z.array(customSectionSchema).max(SECTION_CAPS.customSections);

export const defaultCustomSectionItem: Omit<CustomSectionItemInput, "id"> = {
  heading: "",
  subheading: "",
  dateRange: "",
  description: "",
};

// Client-safe home for this type (service.ts is server-only).
export const DELETED_ENTRY_SECTIONS = [
  "employment",
  "education",
  "skills",
  "languages",
  "links",
  "custom",
] as const;
export type DeletedEntrySection = (typeof DELETED_ENTRY_SECTIONS)[number];
export const deletedEntrySectionSchema = z.enum(DELETED_ENTRY_SECTIONS);

export const TEMPLATE_IDS = [
  "minimal",
  "modern",
  "classic",
  "essential",
  "professional",
  "signal",
  "fieldnote",
  "numeral",
  "fullstop",
  "banner",
  "foundry",
  "council",
  "confetti",
  "ledger",
  "atelier",
  "milan",
] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];
export const templateIdSchema = z.enum(TEMPLATE_IDS);

// Independent of templateId, applies across whichever template is
// selected, so switching templates doesn't lose a chosen color. `null`
// means "no override" — each template keeps its own default accent.
export const accentColorSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i, "Use a hex color like #2563eb")
  .nullable();
export const PRESET_ACCENT_COLORS = [
  "#18181b",
  "#2563eb",
  "#059669",
  "#dc2626",
  "#d97706",
  "#7c3aed",
] as const;

// A deliberately small, curated font list, not "any Google Font" — keeps
// FOUT/bundle risk bounded. "system-sans"/"system-serif" reuse whichever
// stack the template already ships; "inter"/"lora"/"lato" are real
// next/font/google-loaded alternatives. All nullable — unset means "use
// the template's own default."
export const FONT_IDS = ["system-sans", "system-serif", "inter", "lora", "lato"] as const;
export type FontId = (typeof FONT_IDS)[number];
const fontIdSchema = z.enum(FONT_IDS).nullable();

// Percentage-based (100 = a template's default), not a raw CSS
// line-height number — keeps the slider's value legible ("120%") without
// the UI needing to know each template's own base figure.
export const LINE_HEIGHT_MIN = 80;
export const LINE_HEIGHT_MAX = 160;
const lineHeightPercentSchema = z.number().min(LINE_HEIGHT_MIN).max(LINE_HEIGHT_MAX).nullable();

// Discrete stops, not a free continuous value — avoids a user dragging
// into an unreadably tiny/huge extreme the way a raw px input would allow.
export const FONT_SIZE_STEPS = ["s", "m", "l"] as const;
export type FontSizeStep = (typeof FONT_SIZE_STEPS)[number];
const fontSizeStepSchema = z.enum(FONT_SIZE_STEPS).nullable();

export const textSettingsSchema = z.object({
  fontFamily: fontIdSchema,
  lineHeight: lineHeightPercentSchema,
  fontSize: fontSizeStepSchema,
});
export type TextSettingsInput = z.infer<typeof textSettingsSchema>;

// The language the resume document prints in (spec 0013, AC-6).
export const documentLanguageSchema = z.enum(SUPPORTED_LOCALES);
export const defaultTextSettings: TextSettingsInput = {
  fontFamily: null,
  lineHeight: null,
  fontSize: null,
};

const PAGE_FORMATS = ["a4", "letter"] as const;
export type PageFormat = (typeof PAGE_FORMATS)[number];
const pageFormatSchema = z.enum(PAGE_FORMATS).nullable();

// "Mar 2022" / "03/2022" / "2022-03" — swaps resume-preview.tsx's own
// month-formatting function; "iso" matches the raw <input type="month">
// value already stored, so it's a genuine no-op formatter.
const DATE_FORMATS = ["short-month-year", "numeric-slash", "iso"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];
const dateFormatSchema = z.enum(DATE_FORMATS).nullable();

// Page margins, in inches. No separate "Header & Footer" control —
// Jovra's templates have no running header/footer distinct from
// ordinary page padding, so there'd be nothing for it to move.
export const PAGE_MARGIN_MIN = 0.25;
export const PAGE_MARGIN_MAX = 1.5;
const pageMarginSchema = z.number().min(PAGE_MARGIN_MIN).max(PAGE_MARGIN_MAX).nullable();

// Internal spacing, in pt.
export const SPACING_PT_MIN = 0;
export const SPACING_PT_MAX = 36;
const spacingPtSchema = z.number().min(SPACING_PT_MIN).max(SPACING_PT_MAX).nullable();

export const layoutSettingsSchema = z.object({
  pageFormat: pageFormatSchema,
  dateFormat: dateFormatSchema,
  marginTopBottom: pageMarginSchema,
  marginLeftRight: pageMarginSchema,
  sectionGap: spacingPtSchema,
  titleGap: spacingPtSchema,
  entryGap: spacingPtSchema,
  contentGap: spacingPtSchema,
});
export type LayoutSettingsInput = z.infer<typeof layoutSettingsSchema>;
export const defaultLayoutSettings: LayoutSettingsInput = {
  pageFormat: null,
  dateFormat: null,
  marginTopBottom: null,
  marginLeftRight: null,
  sectionGap: null,
  titleGap: null,
  entryGap: null,
  contentGap: null,
};

// Trimmed, non-empty — an empty name would make the document list unusable.
export const DEFAULT_RESUME_NAME = "Resume";
export const resumeNameSchema = z
  .string()
  .trim()
  .min(1, validationMessage("nameRequired"))
  .max(FIELD_MAX.resumeName, validationMessage("textMax", FIELD_MAX.resumeName));

// Order entries are either a built-in section key or "custom:<sectionId>".
export const sectionOrderSchema = z.array(z.string()).max(SECTION_CAPS.sectionOrder);

export const defaultSectionOrder: string[] = ["employment", "education", "skills", "languages"];

// The onboarding wizard's handoff, shared by finishOnboardingAction and
// the /builder/new/finish page it redirects through, so the two cannot
// drift apart on what a resume may be seeded with.
export const onboardingResumeSchema = z.object({
  templateId: templateIdSchema,
  fullName: z.string().trim().max(FIELD_MAX.fullName),
  email: z.union([z.literal(""), z.email()]),
});

// The same fields as they arrive on /builder/new/finish: query parameters,
// which anyone can write and which Auth.js's post-sign-in redirect is the
// only legitimate source of. Each field falls back to its empty/default
// value instead of failing the parse — that page is the tail of signup, so
// a bad parameter must cost the seeded value, never the resume. Derived
// from the shape above rather than restated, so the limits stay in step.
export const onboardingResumeParamsSchema = z.object({
  templateId: onboardingResumeSchema.shape.templateId.catch("minimal"),
  fullName: onboardingResumeSchema.shape.fullName.catch(""),
  email: onboardingResumeSchema.shape.email.catch(""),
});

export const COVER_LETTER_TEMPLATE_IDS = ["formal", "modern"] as const;
export type CoverLetterTemplateId = (typeof COVER_LETTER_TEMPLATE_IDS)[number];
const coverLetterTemplateIdSchema = z.enum(COVER_LETTER_TEMPLATE_IDS);

// A real generation input, threaded into generateCoverLetterAction's
// system prompt — deliberately not part of coverLetterSchema/persisted,
// since it's an ephemeral generation input, not saved document content.
export const COVER_LETTER_TONES = ["direct", "warm", "formal", "brief"] as const;
export type CoverLetterTone = (typeof COVER_LETTER_TONES)[number];

export const coverLetterSchema = z.object({
  templateId: coverLetterTemplateIdSchema,
  // Capped on the server only (HTML_FIELD_MAX, findOverCapHtmlField), so
  // the form never blocks on it.
  body: z.string(),
});

export type CoverLetterInput = z.infer<typeof coverLetterSchema>;

export const defaultCoverLetter: CoverLetterInput = {
  templateId: "formal",
  body: "",
};
