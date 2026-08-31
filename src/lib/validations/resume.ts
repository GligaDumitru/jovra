import { z } from "zod";

// Resume sections are draft/autosave state, not a gated submission — fields
// stay lenient (no "required") so saving mid-fill-out never blocks on an
// empty field the user hasn't gotten to yet. Format checks (email, url) still
// apply when a value is present.
//
// Bullet/summary-style free text (the fields a user actually writes prose
// into, as opposed to short identity fields) is deliberately NOT
// length-capped in Zod — the PRD's own validation table (§7) calls this out
// as "Warning only, with live counter", not blocking, and a resume builder
// whose only real competitor is an unconstrained Word document shouldn't be
// stricter than Word. SOFT_TEXT_LIMIT is a display-only figure the UI shows
// as a counter (see CharacterCounter) — it never rejects a save.
export const SOFT_TEXT_LIMIT = 2000;

// Target-country list backing locale-aware default visibility (PRD §5.4/§8.8)
// — kept small and explicit rather than a full ISO country list, since only
// these actually drive a different default (see getLocaleVisibilityDefaults,
// src/lib/resume/locale-visibility.ts). "" means "not set" and defaults
// hidden, same as any locale not in this list.
export const TARGET_LOCALES = ["US", "UK", "CA", "DE", "AT", "CH", "FR"] as const;
export type TargetLocale = (typeof TARGET_LOCALES)[number];
export const targetLocaleSchema = z.union([z.literal(""), z.enum(TARGET_LOCALES)]);

// Epic 10 — a real Vercel Blob asset, not just a bare URL string: keeping
// `pathname` (the blob's own storage key) alongside `url` is what lets a
// replace/remove flow actually delete the previous blob (`del(pathname)`)
// instead of leaking orphaned files in storage every time a user changes
// their photo. Nullable as a whole object — "no photo" and "photo, but its
// url happens to be empty" would otherwise be two different invalid states
// to guard against everywhere this gets read.
export const photoSchema = z
  .object({
    url: z.url(),
    pathname: z.string(),
  })
  .nullable();

export type PhotoInput = z.infer<typeof photoSchema>;

export const personalDetailsSchema = z.object({
  fullName: z.string().trim().max(120, "Keep it under 120 characters"),
  headline: z.string().trim().max(160, "Keep it under 160 characters"),
  email: z.union([z.literal(""), z.email("Enter a valid email")]),
  // `phone` stays the single rendered value every consumer (preview, PDF/
  // DOCX export, AI resume summarizer) already reads as one flat string —
  // zero changes needed at any of those. `phoneCountry` (ISO 3166-1
  // alpha-2, "" = none picked yet) exists only so the PhoneInput UI can
  // re-select the right country/dial-code on reload; PhoneInput composes
  // the two into `phone`'s actual stored value on every edit, same
  // "derived field lives in the DB too, for convenience, not as a second
  // source of truth" shape as nothing else in this schema currently needs,
  // but the alternative (reverse-parsing a dial code back out of an
  // arbitrary stored string) is far more fragile.
  phone: z.string().trim().max(40, "Keep it under 40 characters"),
  phoneCountry: z.string().max(2),
  location: z.string().trim().max(120, "Keep it under 120 characters"),
  summary: z.string().trim(),
  locale: targetLocaleSchema,
  dateOfBirth: z.string().trim().max(40, "Keep it under 40 characters"),
  showDateOfBirth: z.boolean(),
  maritalStatus: z.string().trim().max(40, "Keep it under 40 characters"),
  showMaritalStatus: z.boolean(),
  // Epic 14 — separate from `locale` (the target-country selector driving
  // default field visibility, Epic 9): nationality is the candidate's own
  // identity, locale is which market's hiring norms they're targeting.
  // Genuinely different fields, deliberately not conflated even though
  // they're adjacent concepts.
  nationality: z.string().trim().max(80, "Keep it under 80 characters"),
  // Epic 10 — set/cleared by uploadPhotoAction/removePhotoAction directly
  // (immediate, like accentColor/templateId), never typed into by the
  // regular personal-details autosave path.
  photo: photoSchema,
  // PRD §5.4/§8.8 groups photo with dateOfBirth/maritalStatus under the
  // same locale-norm rule — independent of whether `photo` itself is set,
  // same as showDateOfBirth is independent of dateOfBirth's own value, so
  // a photo uploaded for one target locale can be hidden without deleting
  // it if the user re-targets to a market where it's a liability.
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

export const LINK_TYPES = ["linkedin", "portfolio", "other"] as const;
export type LinkType = (typeof LINK_TYPES)[number];
export const linkTypeSchema = z.enum(LINK_TYPES);
export const LINK_TYPE_LABELS: Record<LinkType, string> = {
  linkedin: "LinkedIn",
  portfolio: "Portfolio",
  other: "Website",
};

export const linkEntrySchema = z.object({
  id: z.string(),
  label: z.string().trim().max(60, "Keep it under 60 characters"),
  url: z.string().trim().max(200, "Keep it under 200 characters").transform(withHttpsPrefix),
  type: linkTypeSchema,
});

export type LinkEntryInput = z.infer<typeof linkEntrySchema>;

export const linksSchema = z.array(linkEntrySchema);

export const defaultLinkEntry: Omit<LinkEntryInput, "id"> = {
  label: "",
  url: "",
  type: "other",
};

export const employmentEntrySchema = z
  .object({
    id: z.string(),
    company: z.string().trim().max(160, "Keep it under 160 characters"),
    title: z.string().trim().max(160, "Keep it under 160 characters"),
    location: z.string().trim().max(120, "Keep it under 120 characters"),
    startDate: z.string().trim().max(20),
    endDate: z.string().trim().max(20),
    current: z.boolean(),
    description: z.string().trim(),
  })
  // Month inputs (YYYY-MM) sort lexicographically, so a plain string
  // comparison is correct here. Blocking, not just a warning — an end date
  // before the start date can only ever be a mistake, never a legitimate
  // resume (unlike e.g. overlapping entries, which are real and allowed).
  .refine(
    (entry) =>
      entry.current || !entry.startDate || !entry.endDate || entry.endDate >= entry.startDate,
    {
      message: "End date can't be before the start date",
      path: ["endDate"],
    },
  );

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

export const educationEntrySchema = z
  .object({
    id: z.string(),
    school: z.string().trim().max(160, "Keep it under 160 characters"),
    degree: z.string().trim().max(160, "Keep it under 160 characters"),
    field: z.string().trim().max(160, "Keep it under 160 characters"),
    startDate: z.string().trim().max(20),
    endDate: z.string().trim().max(20),
    current: z.boolean(),
    description: z.string().trim(),
  })
  .refine(
    (entry) =>
      entry.current || !entry.startDate || !entry.endDate || entry.endDate >= entry.startDate,
    {
      message: "End date can't be before the start date",
      path: ["endDate"],
    },
  );

export type EducationEntryInput = z.infer<typeof educationEntrySchema>;

export const educationSchema = z.array(educationEntrySchema);

export const defaultEducationEntry: Omit<EducationEntryInput, "id"> = {
  school: "",
  degree: "",
  field: "",
  startDate: "",
  endDate: "",
  current: false,
  description: "",
};

// Proficiency level (Epic 14, "Essential" template's skill/language bars)
// — a real, deliberate reopening of a trade-off the PRD itself argues
// against project-wide (§18.7: self-rated proficiency is "unverifiable,
// often inflated"), decided explicitly rather than silently: scoped to
// this one optional field per skill/language, nullable so every other
// template keeps rendering exactly as it always has (no bar without a
// level) — not a blanket reversal of that stance. `.optional()` alongside
// `.nullable()` so a skill entry saved before this field existed (missing
// the key entirely, not `null`) still validates — the same class of bug
// Epic 9's dateOfBirth/maritalStatus hit, avoided here since there's no
// read-time migration helper for entries nested inside an array.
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
  id: z.string(),
  name: z.string().trim().max(60, "Keep it under 60 characters"),
  level: proficiencyLevelSchema,
});

export type SkillEntryInput = z.infer<typeof skillEntrySchema>;

export const skillsSchema = z.array(skillEntrySchema);

export const languageEntrySchema = z.object({
  id: z.string(),
  name: z.string().trim().max(60, "Keep it under 60 characters"),
  level: proficiencyLevelSchema,
});

export type LanguageEntryInput = z.infer<typeof languageEntrySchema>;

export const languagesSchema = z.array(languageEntrySchema);

export const customSectionItemSchema = z.object({
  id: z.string(),
  heading: z.string().trim().max(160, "Keep it under 160 characters"),
  subheading: z.string().trim().max(160, "Keep it under 160 characters"),
  dateRange: z.string().trim().max(60, "Keep it under 60 characters"),
  description: z.string().trim(),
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

// Client-safe home for this type (service.ts is server-only) — shared by
// the restore-tombstone flow's client components and server actions alike.
export const DELETED_ENTRY_SECTIONS = [
  "employment",
  "education",
  "skills",
  "languages",
  "links",
  "custom",
] as const;
export type DeletedEntrySection = (typeof DELETED_ENTRY_SECTIONS)[number];

export const TEMPLATE_IDS = ["minimal", "modern", "classic", "essential", "professional"] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];
export const templateIdSchema = z.enum(TEMPLATE_IDS);

// Accent color (Epic 8a) — independent of templateId, applies across
// whichever template is selected via a CSS custom property
// (template-styles.ts's --accent-color), so switching templates doesn't
// silently lose a chosen color. `null` means "no override" — each
// template keeps its own built-in default accent (e.g. modern's blue,
// minimal/classic's neutral gray), matching every resume created before
// this field existed.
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

// Text customization (Epic 8b) — a deliberately small, curated font list
// (not "any Google Font"), matching this project's existing next/font
// loading pattern (Geist Sans/Mono in layout.tsx) to keep FOUT/bundle risk
// bounded. "system-sans"/"system-serif" reuse whichever built-in stack the
// selected template already ships (zero extra load); "inter"/"lora" are
// real next/font/google-loaded alternatives, one modern sans + one modern
// serif. All three fields are independently nullable — unset means "use
// the template's own default," the same override-vs-fallback shape
// accentColor already established.
export const FONT_IDS = ["system-sans", "system-serif", "inter", "lora"] as const;
export type FontId = (typeof FONT_IDS)[number];
export const fontIdSchema = z.enum(FONT_IDS).nullable();

// Percentage-based (100 = a template's own default 1.4 line-height), not a
// raw CSS line-height number — keeps the slider's displayed value legible
// ("120%") without the UI needing to know each template's own base figure.
export const LINE_HEIGHT_MIN = 80;
export const LINE_HEIGHT_MAX = 160;
export const lineHeightPercentSchema = z
  .number()
  .min(LINE_HEIGHT_MIN)
  .max(LINE_HEIGHT_MAX)
  .nullable();

// Discrete stops (PRD reference shows a named readout, e.g. "S"), not a
// free continuous value — simpler data model, and it avoids a user
// dragging into an unreadably tiny/huge extreme the way a raw px input
// would allow.
export const FONT_SIZE_STEPS = ["s", "m", "l"] as const;
export type FontSizeStep = (typeof FONT_SIZE_STEPS)[number];
export const fontSizeStepSchema = z.enum(FONT_SIZE_STEPS).nullable();

export const textSettingsSchema = z.object({
  fontFamily: fontIdSchema,
  lineHeight: lineHeightPercentSchema,
  fontSize: fontSizeStepSchema,
});
export type TextSettingsInput = z.infer<typeof textSettingsSchema>;
export const defaultTextSettings: TextSettingsInput = {
  fontFamily: null,
  lineHeight: null,
  fontSize: null,
};

// Layout customization (Epic 8c).
export const PAGE_FORMATS = ["a4", "letter"] as const;
export type PageFormat = (typeof PAGE_FORMATS)[number];
export const pageFormatSchema = z.enum(PAGE_FORMATS).nullable();

// "Mar 2022" / "03/2022" / "2022-03" — swaps resume-preview.tsx's own
// month-formatting function; the third option matches the raw <input
// type="month"> value already stored, so it's a genuine no-op formatter,
// not just "the default."
export const DATE_FORMATS = ["short-month-year", "numeric-slash", "iso"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];
export const dateFormatSchema = z.enum(DATE_FORMATS).nullable();

// Page margins, in inches — matches the reference's own unit for these
// two controls. Reference also shows a third, separate "Header & Footer"
// inches control; not built here, since Jovra's templates have no running
// header/footer region distinct from ordinary top/bottom page padding —
// there'd be nothing for a third control to actually move.
export const PAGE_MARGIN_MIN = 0.25;
export const PAGE_MARGIN_MAX = 1.5;
export const pageMarginSchema = z.number().min(PAGE_MARGIN_MIN).max(PAGE_MARGIN_MAX).nullable();

// Internal spacing, in pt — matches the reference's own unit for these
// four controls.
export const SPACING_PT_MIN = 0;
export const SPACING_PT_MAX = 36;
export const spacingPtSchema = z.number().min(SPACING_PT_MIN).max(SPACING_PT_MAX).nullable();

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

// Document rename (Epic 15) — trimmed, non-empty (an empty name would make
// a future document list unusable), same 120-char ceiling as other
// identity-ish short fields (fullName, headline).
export const DEFAULT_RESUME_NAME = "Resume";
export const resumeNameSchema = z
  .string()
  .trim()
  .min(1, "Give it a name")
  .max(120, "Keep it under 120 characters");

// "languages" added for Epic 14 — a real, always-present built-in section
// like the other three (shown in the edit form even with zero entries),
// not gated behind having a language yet. Existing resumes predating
// this field get it appended at read time in resume-preview.tsx and
// builder-shell.tsx's own section-order derivation, the same
// missing-key-append pattern already used there for custom sections.
export const BUILT_IN_SECTIONS = ["employment", "education", "skills", "languages"] as const;
export type BuiltInSection = (typeof BUILT_IN_SECTIONS)[number];

// Order entries are either a built-in section key or "custom:<sectionId>".
export const sectionOrderSchema = z.array(z.string());

export const defaultSectionOrder: string[] = ["employment", "education", "skills", "languages"];

export const COVER_LETTER_TEMPLATE_IDS = ["formal", "modern"] as const;
export type CoverLetterTemplateId = (typeof COVER_LETTER_TEMPLATE_IDS)[number];
export const coverLetterTemplateIdSchema = z.enum(COVER_LETTER_TEMPLATE_IDS);

// Resume Builder restyle (docs/restyle-backlog.md, Epic 6) — the Cover
// Letter Builder's tone chips row. A real generation input, not decoration:
// threaded into generateCoverLetterAction's system prompt (src/app/actions/
// ai.ts). Deliberately NOT part of coverLetterSchema/persisted — like
// jobDescription in cover-letter-shell.tsx, it's an ephemeral generation
// input, not saved document content, so it doesn't need its own migration.
export const COVER_LETTER_TONES = ["direct", "warm", "formal", "brief"] as const;
export type CoverLetterTone = (typeof COVER_LETTER_TONES)[number];

export const coverLetterSchema = z.object({
  templateId: coverLetterTemplateIdSchema,
  body: z.string().max(20000, "Keep it under 20,000 characters"),
});

export type CoverLetterInput = z.infer<typeof coverLetterSchema>;

export const defaultCoverLetter: CoverLetterInput = {
  templateId: "formal",
  body: "",
};
