import { Schema, model, models } from "mongoose";

import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "@/i18n/locales";
import { CHECKED_SECTIONS } from "@/lib/resume/section-versions";
import { TEMPLATE_IDS } from "@/lib/validations/resume";

const personalDetailsSchema = new Schema(
  {
    fullName: { type: String, default: "" },
    headline: { type: String, default: "" },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    // ISO 3166-1 alpha-2 — re-selects the right country/dial-code in
    // PhoneInput on reload; `phone` itself stays the one flat string every
    // consumer reads.
    phoneCountry: { type: String, default: "" },
    location: { type: String, default: "" },
    website: { type: String, default: "" },
    summary: { type: String, default: "" },
    // Target-country selector — drives default visibility of
    // dateOfBirth/maritalStatus below, never their content. "" defaults to
    // hidden (privacy-conservative).
    locale: { type: String, default: "" },
    dateOfBirth: { type: String, default: "" },
    showDateOfBirth: { type: Boolean, default: false },
    maritalStatus: { type: String, default: "" },
    showMaritalStatus: { type: Boolean, default: false },
    // Candidate's own nationality — distinct from the target-country
    // `locale` above.
    nationality: { type: String, default: "" },
    // Real Vercel Blob asset (url + pathname, pathname needed to del() the
    // old blob on replace/remove). The two inner fields must both be
    // present or neither — enforced by validations/resume.ts's photoSchema.
    photo: {
      type: new Schema({ url: String, pathname: String }, { _id: false }),
      default: null,
    },
    // Same locale-norm default-visibility rule as dateOfBirth/maritalStatus
    // above, but can't default purely off `photo`'s own value the way those
    // fields could — existing resumes already had visible photo uploads
    // before this flag existed.
    showPhoto: { type: Boolean, default: false },
  },
  { _id: false },
);

// Every field null by default means "use the selected template's own
// built-in value" — same override-vs-fallback shape as accentColor below.
const textSettingsSchema = new Schema(
  {
    fontFamily: { type: String, default: null },
    lineHeight: { type: Number, default: null },
    fontSize: { type: String, default: null },
  },
  { _id: false },
);

// Same null-means-template-default shape.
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

// Shared shape between skills and languages below, null by default (no
// bar rendered).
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

// One optional counter per checked section (spec 0014). Declared, because
// strict mode would drop the `$inc` on an unknown path.
const sectionVersionsSchema = new Schema(
  Object.fromEntries(CHECKED_SECTIONS.map((section) => [section, { type: Number }])),
  { _id: false },
);

const resumeSchema = new Schema(
  {
    // Exactly one of userId/anonId is set. anonId is cleared once claimed by a
    // logged-in user (see src/lib/resume/service.ts) so a stale cookie can't
    // re-claim an already-attached draft.
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    anonId: { type: String, default: null },
    // User-facing label, not part of any section's content.
    name: { type: String, default: "Resume" },
    // The language the document itself prints in (headings, dates, AI
    // text), whatever the reader's UI language (spec 0013, AC-4). Not
    // personalDetails.locale, which is the target country. A row from
    // before this field reads as "en" (normalised on every load).
    documentLanguage: { type: String, enum: SUPPORTED_LOCALES, default: DEFAULT_LOCALE },
    templateId: {
      type: String,
      // The shared list, not a copy: a copy here once missed 11 templates,
      // and create() rejects any id that isn't in it.
      enum: TEMPLATE_IDS,
      default: "minimal",
    },
    // null means "use the selected template's own built-in default," not
    // "unset/broken."
    accentColor: { type: String, default: null },
    // One flag per section, not per-entry — each entry still carries its
    // own optional level; this only controls whether it renders. Defaults
    // true to match behavior before this flag existed.
    skillsShowLevel: { type: Boolean, default: true },
    languagesShowLevel: { type: Boolean, default: true },
    textSettings: { type: textSettingsSchema, default: () => ({}) },
    layoutSettings: { type: layoutSettingsSchema, default: () => ({}) },
    personalDetails: { type: personalDetailsSchema, default: () => ({}) },
    // Supersedes personalDetails.website (kept there, unused, only for
    // read-time migration — see resolveLinks() in resume/service.ts) with a
    // proper repeatable list.
    links: { type: [linkEntrySchema], default: [] },
    employment: { type: [employmentEntrySchema], default: [] },
    education: { type: [educationEntrySchema], default: [] },
    // Case-insensitive dedup is already enforced client-side; this is a
    // persistence-layer backstop for writes that bypass that form. Only
    // triggers via saveResumeSection's findOneAndUpdate({ runValidators:
    // true }) — Mongoose skips validators on findOneAndUpdate by default.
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
    // Same document as the resume rather than a separate model — a cover
    // letter belongs to the same identity, nothing to duplicate.
    coverLetter: { type: coverLetterSchema, default: () => ({}) },
    // No default: a missing object or counter reads as 0, so existing rows
    // need no backfill (see resolveSectionVersions).
    sectionVersions: { type: sectionVersionsSchema },
    // Generated once and kept stable so re-enabling sharing doesn't break
    // an old link; disabling sharing 404s it via sharingEnabled instead of
    // invalidating shareId.
    //
    // No `default` here on purpose — a sparse unique index only excludes
    // fields genuinely absent, not ones explicitly `null`. Defaulting to
    // null would collide every never-shared resume on that same null value
    // (caused a real production incident before this was fixed).
    shareId: { type: String },
    sharingEnabled: { type: Boolean, default: false },
    // A share link that never expires is a credential with no end date:
    // it outlives the job hunt it was made for, and the only way to stop
    // it is to notice and turn sharing off. Set when sharing is enabled
    // or the link is rotated; null on links created before this existed,
    // which getSharedResume treats as non-expiring so nobody's live link
    // breaks on deploy.
    shareExpiresAt: { type: Date, default: null },
    // Soft-delete, 30-day TTL (MongoDB only expires documents with a real
    // Date here, so `null` is permanently exempt). Longer than
    // DeletedResumeEntry's 24h since a whole resume is costlier to lose.
    archivedAt: { type: Date, default: null },
    // Set by the export routes; powers "last exported" on the dashboard.
    lastExportedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Every index is declared here, by name, and none on a field: a field's
// `index: true` and a schema index on the same key used to give MongoDB two
// definitions under one default name, so the archivedAt TTL never got
// built (a plain index won and the TTL failed). The app does not build
// these at startup (autoIndex is off, see src/lib/db.ts);
// scripts/db/resume-indexes.ts reports the live ones and applies changes.
// The first three keep MongoDB's default names, which is what they are
// already called on every existing database.
const DAY_SECONDS = 24 * 60 * 60;
export const ARCHIVED_RESUME_RETENTION_SECONDS = 30 * DAY_SECONDS;
export const ANON_DRAFT_RETENTION_SECONDS = 90 * DAY_SECONDS;

resumeSchema.index({ userId: 1 }, { name: "userId_1" });
// The dashboard list: a user's active resumes, newest first, filter and
// sort from one index (spec 0009, AC-6). userId_1 stays for the other
// lookups by owner.
resumeSchema.index({ userId: 1, archivedAt: 1, updatedAt: -1 }, { name: "user_active_updated" });
resumeSchema.index({ anonId: 1 }, { name: "anonId_1" });
// Sparse, with no `default` on the field (see shareId above).
resumeSchema.index({ shareId: 1 }, { name: "shareId_1", unique: true, sparse: true });
// Backs the "is any row still using this photo" check before a photo blob
// is deleted (spec 0005, AC-10). Sparse: most resumes have no photo.
resumeSchema.index(
  { "personalDetails.photo.pathname": 1 },
  { name: "photo_pathname_1", sparse: true },
);
resumeSchema.index(
  { archivedAt: 1 },
  { name: "archived_ttl", expireAfterSeconds: ARCHIVED_RESUME_RETENTION_SECONDS },
);
// Signed out drafts nobody has touched for 90 days. Only documents with a
// string anonId are in this index; claiming a draft sets anonId to null,
// which takes it out, so an account's resumes are never expired by it.
// updatedAt is renewed by every save (Mongoose timestamps).
resumeSchema.index(
  { updatedAt: 1 },
  {
    name: "anon_draft_ttl",
    expireAfterSeconds: ANON_DRAFT_RETENTION_SECONDS,
    partialFilterExpression: { anonId: { $type: "string" } },
  },
);

export const ResumeModel = models.Resume ?? model("Resume", resumeSchema);
