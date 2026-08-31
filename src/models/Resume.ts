import { Schema, model, models, type InferSchemaType } from "mongoose";

const personalDetailsSchema = new Schema(
  {
    fullName: { type: String, default: "" },
    headline: { type: String, default: "" },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    // ISO 3166-1 alpha-2 — re-selects the right country/dial-code in the
    // PhoneInput UI on reload; `phone` itself stays the one flat string
    // every consumer (preview/export/AI) already reads, see
    // validations/resume.ts's own comment for why this is a convenience
    // field, not a second source of truth for the number's content.
    phoneCountry: { type: String, default: "" },
    location: { type: String, default: "" },
    website: { type: String, default: "" },
    summary: { type: String, default: "" },
    // Target-country selector (PRD §3.13/§5.4/§8.8) — drives the default
    // visibility of dateOfBirth/maritalStatus below, never their content.
    // "" (unset) intentionally defaults to hidden, the privacy-conservative
    // choice, same reasoning the PRD gives for the US/UK/Canada case.
    locale: { type: String, default: "" },
    dateOfBirth: { type: String, default: "" },
    showDateOfBirth: { type: Boolean, default: false },
    maritalStatus: { type: String, default: "" },
    showMaritalStatus: { type: Boolean, default: false },
    // Epic 14 — separate from locale above (target country vs. the
    // candidate's own nationality), rendered in the Essential template's
    // sidebar Details block.
    nationality: { type: String, default: "" },
    // Epic 10 — real Vercel Blob asset (url + pathname, the latter needed
    // to del() the old blob on replace/remove), not a bare url string.
    // null by default: subdocument is required by Mongoose (no top-level
    // `required: false` needed since this itself isn't a required field),
    // but its own two inner fields must both be present together or not
    // at all — enforced by validations/resume.ts's photoSchema at the Zod
    // layer, not duplicated here.
    photo: {
      type: new Schema({ url: String, pathname: String }, { _id: false }),
      default: null,
    },
    // PRD §5.4/§8.8 groups photo with dateOfBirth/maritalStatus under the
    // same locale-norm default-visibility rule, independent of photo's own
    // value — see resolvePersonalDetails' backward-compat comment in
    // service.ts for why this can't just default `false` blindly the way
    // showDateOfBirth/showMaritalStatus safely did (those were brand-new
    // fields with nothing to regress; photo already had visible uploads).
    showPhoto: { type: Boolean, default: false },
  },
  { _id: false },
);

// Text customization (Epic 8b) — every field null by default, meaning
// "use the selected template's own built-in value," same override-vs-
// fallback shape as accentColor below.
const textSettingsSchema = new Schema(
  {
    fontFamily: { type: String, default: null },
    lineHeight: { type: Number, default: null },
    fontSize: { type: String, default: null },
  },
  { _id: false },
);

// Layout customization (Epic 8c) — same null-means-template-default shape.
const layoutSettingsSchema = new Schema(
  {
    pageFormat: { type: String, default: null },
    dateFormat: { type: String, default: null },
    marginTopBottom: { type: Number, default: null },
    marginLeftRight: { type: Number, default: null },
    sectionGap: { type: Number, default: null },
    titleGap: { type: Number, default: null },
    entryGap: { type: Number, default: null },
    contentGap: { type: Number, default: null },
  },
  { _id: false },
);

const employmentEntrySchema = new Schema(
  {
    id: { type: String, required: true },
    company: { type: String, required: true },
    title: { type: String, required: true },
    location: { type: String, default: "" },
    startDate: { type: String, required: true },
    endDate: { type: String, default: "" },
    current: { type: Boolean, default: false },
    description: { type: String, default: "" },
  },
  { _id: false },
);

const educationEntrySchema = new Schema(
  {
    id: { type: String, required: true },
    school: { type: String, required: true },
    degree: { type: String, required: true },
    field: { type: String, default: "" },
    startDate: { type: String, required: true },
    endDate: { type: String, default: "" },
    current: { type: Boolean, default: false },
    description: { type: String, default: "" },
  },
  { _id: false },
);

// Proficiency level (Epic 14) — shared shape between skills and the new
// languageEntrySchema below, null by default (no bar rendered).
const proficiencyLevel = { type: Number, default: null };

const skillEntrySchema = new Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    level: proficiencyLevel,
  },
  { _id: false },
);

const languageEntrySchema = new Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    level: proficiencyLevel,
  },
  { _id: false },
);

const customSectionItemSchema = new Schema(
  {
    id: { type: String, required: true },
    heading: { type: String, required: true },
    subheading: { type: String, default: "" },
    dateRange: { type: String, default: "" },
    description: { type: String, default: "" },
  },
  { _id: false },
);

const customSectionSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    items: { type: [customSectionItemSchema], default: [] },
  },
  { _id: false },
);

const linkEntrySchema = new Schema(
  {
    id: { type: String, required: true },
    label: { type: String, default: "" },
    url: { type: String, required: true },
    type: { type: String, enum: ["linkedin", "portfolio", "other"], default: "other" },
  },
  { _id: false },
);

const coverLetterSchema = new Schema(
  {
    templateId: { type: String, enum: ["formal", "modern"], default: "formal" },
    // Tiptap's HTML output — rendered directly (as trusted, self-authored
    // content) in both the live preview and the PDF export template.
    body: { type: String, default: "" },
  },
  { _id: false },
);

const resumeSchema = new Schema(
  {
    // Exactly one of userId/anonId is set. anonId is cleared once claimed by a
    // logged-in user (see src/lib/resume/service.ts) so a stale cookie can't
    // re-claim an already-attached draft.
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    anonId: { type: String, default: null, index: true },
    // Document-rename affordance (Epic 15) — a user-facing label, not part
    // of any section's content. Doesn't need Epic 7's multi-document
    // dashboard to exist; if that ships later, this same field is exactly
    // what it would list documents by.
    name: { type: String, default: "Resume" },
    templateId: {
      type: String,
      enum: ["minimal", "modern", "classic", "essential", "professional"],
      default: "minimal",
    },
    // Accent color override (Epic 8a) — null means "use the selected
    // template's own built-in default," not "unset/broken."
    accentColor: { type: String, default: null },
    // Skill/language proficiency level display (resume.io-style redesign,
    // 2026-08-30) — one flag per section, not per-entry: each entry still
    // carries its own optional level (proficiencyLevelSchema, unchanged),
    // this only controls whether the resume actually renders it. Default
    // true matches every resume's behavior before this flag existed (a
    // set level always rendered).
    skillsShowLevel: { type: Boolean, default: true },
    languagesShowLevel: { type: Boolean, default: true },
    textSettings: { type: textSettingsSchema, default: () => ({}) },
    layoutSettings: { type: layoutSettingsSchema, default: () => ({}) },
    personalDetails: { type: personalDetailsSchema, default: () => ({}) },
    // Superseded personalDetails.website (kept on that schema, unused going
    // forward, for read-time migration only — see resolveLinks() in
    // src/lib/resume/service.ts) with a proper repeatable list, since a
    // resume legitimately has more than one professional link.
    links: { type: [linkEntrySchema], default: [] },
    employment: { type: [employmentEntrySchema], default: [] },
    education: { type: [educationEntrySchema], default: [] },
    // Case-insensitive dedup (PRD §5.9) is already enforced client-side
    // (skills-form.tsx, before this ever reaches a save) — this is a
    // defense-in-depth backstop at the persistence layer, catching a
    // duplicate written via any path that bypasses that form (e.g. a
    // direct API call), not a replacement for it. Only saveResumeSection's
    // own findOneAndUpdate({ runValidators: true }) actually triggers this
    // — Mongoose skips schema validators on findOneAndUpdate by default.
    skills: {
      type: [skillEntrySchema],
      default: [],
      validate: {
        validator(items: { name: string }[]) {
          const seen = new Set<string>();
          for (const item of items) {
            const key = item.name.trim().toLowerCase();
            if (seen.has(key)) {
              return false;
            }
            seen.add(key);
          }
          return true;
        },
        message: "Duplicate skill names are not allowed.",
      },
    },
    languages: { type: [languageEntrySchema], default: [] },
    customSections: { type: [customSectionSchema], default: [] },
    sectionOrder: {
      type: [String],
      default: ["employment", "education", "skills", "languages"],
    },
    // Reuses this same document (one per user/anon-draft) rather than a
    // separate model+draft-cookie-claim system — the cover letter belongs
    // to the same identity as the resume, so there's nothing to duplicate.
    coverLetter: { type: coverLetterSchema, default: () => ({}) },
    // shareId is generated once (kept stable so an old link doesn't break
    // when re-enabling) and never used for lookups on its own — the public
    // route also requires sharingEnabled, so disabling sharing immediately
    // 404s the old link without needing to invalidate/regenerate it.
    //
    // No `default` here deliberately — a sparse unique index only excludes
    // documents where the field is genuinely absent, not ones explicitly
    // set to `null`. A `default: null` writes a real null to every resume,
    // so the moment two resumes have never been shared, they collide on
    // that shared null value (a real production incident, caused this).
    // Leaving the field unset until sharing is actually enabled keeps it
    // correctly excluded from the uniqueness check.
    shareId: { type: String, unique: true, sparse: true },
    sharingEnabled: { type: Boolean, default: false },
    // Document-level soft-delete (Epic 7) — same proven shape as
    // DeletedResumeEntry's per-entry tombstones (a TTL index on a
    // nullable date field; MongoDB's TTL monitor only ever expires
    // documents where the field holds a real Date, so `null` here is
    // permanently exempt, not "expires immediately"). 30 days, not
    // DeletedResumeEntry's 24h — an entire resume is far more expensive to
    // reconstruct than one deleted skill, so this is deliberately a longer
    // "trash" window, matching the retention most mail/file-storage trash
    // folders use.
    archivedAt: { type: Date, default: null, index: true },
    // Dashboard row info (Epic 7) — set by the export routes, read-only
    // elsewhere. Powers "last exported" without needing to infer it from
    // anything else.
    lastExportedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

const ARCHIVED_RESUME_RETENTION_SECONDS = 30 * 24 * 60 * 60;
resumeSchema.index({ archivedAt: 1 }, { expireAfterSeconds: ARCHIVED_RESUME_RETENTION_SECONDS });

export type Resume = InferSchemaType<typeof resumeSchema>;

export const ResumeModel = models.Resume ?? model("Resume", resumeSchema);
