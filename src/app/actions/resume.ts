"use server";

import mongoose from "mongoose";
import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import type { Locale } from "@/i18n/locales";
import { requireUser } from "@/lib/auth/dal";
import { parseValidationMessage } from "@/lib/i18n/field-error";
import { getUiLocale } from "@/lib/i18n/ui-locale";
import { RateLimitedError } from "@/lib/rate-limit";
import { ANON_DRAFT_COOKIE } from "@/lib/resume/anon-cookie";
import type {
  CheckedSection,
  SectionConflict,
  SectionContent,
} from "@/lib/resume/section-versions";
import {
  archiveResume,
  createResume,
  createResumeFromOnboarding,
  duplicateResume,
  getRecentlyDeletedEntries,
  listArchivedResumes,
  recordDeletedEntry,
  renameResume,
  restoreArchivedResume,
  restoreDeletedEntry,
  rotateShareLink,
  saveResumeSection,
  type SectionContentUpdate,
  setSharing,
  type SettingsUpdate,
} from "@/lib/resume/service";
import { sanitizeHtml } from "@/lib/sanitize-html";
import {
  entryIdSchema,
  expectedVersionSchema,
  objectIdSchema,
  optionalResumeIdSchema,
} from "@/lib/validations/ids";
import {
  accentColorSchema,
  type CoverLetterInput,
  coverLetterSchema,
  type CustomSectionInput,
  customSectionItemSchema,
  customSectionsSchema,
  type DeletedEntrySection,
  deletedEntrySectionSchema,
  documentLanguageSchema,
  type EducationEntryInput,
  educationEntrySchema,
  educationSchema,
  type EmploymentEntryInput,
  employmentEntrySchema,
  employmentSchema,
  findOverCapHtmlField,
  HTML_FIELD_MAX,
  type LanguageEntryInput,
  languageEntrySchema,
  languagesSchema,
  type LayoutSettingsInput,
  layoutSettingsSchema,
  type LinkEntryInput,
  linkEntrySchema,
  linksSchema,
  onboardingResumeSchema,
  type PersonalDetailsInput,
  personalDetailsSchema,
  resumeNameSchema,
  sectionOrderSchema,
  type SkillEntryInput,
  skillEntrySchema,
  skillsSchema,
  type TemplateId,
  templateIdSchema,
  type TextSettingsInput,
  textSettingsSchema,
} from "@/lib/validations/resume";

export type SaveResult = { error?: string } | undefined;

// A checked section's save (spec 0014): the new version when it landed, or
// the stored version and content when the save started from an older one.
// A conflict carries an `error` too, so a caller that ignores `conflict`
// still shows a failure.
export type SectionSaveResult<S extends CheckedSection = CheckedSection> =
  | { version: number; error?: undefined; conflict?: undefined }
  | { error: string; conflict?: SectionConflict<SectionContent[S]> };

// Every save action below takes an optional trailing `resumeId` (see
// resume-id-context.tsx). A signed in caller must send it: without one,
// or with one they do not own or that is archived, saveResumeSection
// returns null and these surface that as a real error. An anon caller
// writes to their one draft and the id is ignored.
//
// Server actions are public endpoints and TypeScript types are not checked
// at runtime, so every argument is parsed here before anything else runs.
// A bad argument gets the action's normal error result, never a throw.
//
// Every error result is catalog text in the caller's language (spec 0011,
// AC-9), loaded inside its error path, never at module load.
type BuilderErrorKey =
  | "resumeNotFound"
  | "formInvalid"
  | "skillDuplicateName"
  | "sectionOrderInvalid"
  | "resumeNameInvalid"
  | "accentColorInvalid"
  | "textSettingsInvalid"
  | "documentLanguageInvalid"
  | "layoutSettingsInvalid"
  | "templateInvalid"
  | "coverLetterInvalid"
  | "sharingUpdateFailed"
  | "shareLinkRotateFailed"
  | "entryRestoreFailed"
  | "resumeCreateFailed"
  | "onboardingCreateFailed"
  | "resumeDuplicateFailed"
  | "resumeRenameFailed"
  | "resumeDeleteFailed"
  | "resumeRestoreFailed"
  | "conflict.refused"
  | "conflict.outdatedTab";

async function builderMessage(key: BuilderErrorKey): Promise<string> {
  const t = await getTranslations("Builder");
  return t(key);
}

async function builderError(key: BuilderErrorKey): Promise<{ error: string }> {
  return { error: await builderMessage(key) };
}

async function tooManyRequests(): Promise<{ error: string }> {
  const t = await getTranslations("Uploads");
  return { error: t("tooManyRequests") };
}

// Runs a save with both of saveResumeSection's refusals as this file's error
// result: no resume the caller may write to, and an anon caller whose new
// draft the anon draft limit refused (a throw in the service). Any other
// throw is a real failure and stays one.
async function savedOrError<T>(save: () => Promise<T | null>): Promise<{ error: string } | T> {
  try {
    return (await save()) ?? (await builderError("resumeNotFound"));
  } catch (error) {
    if (error instanceof RateLimitedError) {
      return tooManyRequests();
    }
    throw error;
  }
}

// A list over its SECTION_CAPS limit gets a message naming the limit, so
// the person knows why the save was refused; any other parse failure keeps
// the action's own generic message.
async function invalidInputError(error: z.ZodError, fallback: BuilderErrorKey): Promise<string> {
  const overCap = error.issues.find(
    (issue) => issue.code === "too_big" && issue.origin === "array",
  );
  if (!overCap || overCap.code !== "too_big") {
    return builderMessage(fallback);
  }
  const t = await getTranslations("Builder");
  return t("sectionCapError", { max: Number(overCap.maximum) });
}

// A stored HTML field over HTML_FIELD_MAX (spec 0004, AC-4). Checked after
// a successful parse, so a list over its section cap keeps sectionCapError.
async function htmlTooLongError(): Promise<string> {
  const t = await getTranslations("Builder");
  return t("htmlTooLongError", { max: HTML_FIELD_MAX });
}

function hasOverCapHtml(data: unknown): boolean {
  return findOverCapHtmlField(data) !== null;
}

type ParseOptions<T> = {
  schema: z.ZodType<T>;
  // A key names the action's generic message, replaced by the section cap
  // message when a list is over its cap; a function picks its own.
  invalid: BuilderErrorKey | ((error: z.ZodError) => Promise<string>);
  // Only for actions with HTML (or capped plain text) fields.
  overHtmlCap?: (data: T) => boolean;
};

async function parseInput<T>(
  input: unknown,
  { schema, invalid, overHtmlCap }: ParseOptions<T>,
): Promise<{ data: T } | { error: string }> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      error:
        typeof invalid === "string"
          ? await invalidInputError(parsed.error, invalid)
          : await invalid(parsed.error),
    };
  }
  if (overHtmlCap?.(parsed.data)) {
    return { error: await htmlTooLongError() };
  }
  return { data: parsed.data };
}

// The one save path every save action goes through (spec 0011, AC-3): the
// save target, the version for a checked section, the input with its section
// cap and HTML cap messages, the write, and the result. Each step returns
// the action's error result on a bad argument and never throws for one.
//
// With `section` the save is checked (spec 0014) and `expectedVersion` is
// required. Without it the value is a setting and the last change wins.
// The UI locale is passed down for the one case it matters: a save that
// creates an anon draft gives it that language (spec 0013, AC-5).
async function saveParsed<T>(
  input: unknown,
  resumeId: unknown,
  options: ParseOptions<T> & { toUpdate: (data: T) => SettingsUpdate },
): Promise<SaveResult>;
async function saveParsed<T, S extends CheckedSection>(
  input: unknown,
  resumeId: unknown,
  options: ParseOptions<T> & {
    section: S;
    expectedVersion: unknown;
    toUpdate: (data: T) => SectionContentUpdate;
  },
): Promise<SectionSaveResult<S>>;
async function saveParsed<T>(
  input: unknown,
  resumeId: unknown,
  options: ParseOptions<T> & {
    section?: CheckedSection;
    expectedVersion?: unknown;
    toUpdate: (data: T) => SettingsUpdate | SectionContentUpdate;
  },
): Promise<SaveResult | SectionSaveResult> {
  const target = optionalResumeIdSchema.safeParse(resumeId);
  if (!target.success) {
    return builderError("resumeNotFound");
  }
  const { section } = options;
  const version = section ? expectedVersionSchema.safeParse(options.expectedVersion) : null;
  if (version && !version.success) {
    return builderError("conflict.outdatedTab");
  }
  const parsed = await parseInput(input, options);
  if ("error" in parsed) {
    return parsed;
  }

  const update = options.toUpdate(parsed.data);
  const locale = await getUiLocale();
  if (!section || !version) {
    const saved = await savedOrError(() =>
      saveResumeSection(update as SettingsUpdate, target.data, locale),
    );
    return "error" in saved ? saved : {};
  }
  const saved = await savedOrError(() =>
    saveResumeSection(update as SectionContentUpdate, target.data, locale, {
      section,
      expectedVersion: version.data,
    }),
  );
  if ("error" in saved) {
    return saved;
  }
  if (saved.status === "conflict") {
    return {
      ...(await builderError("conflict.refused")),
      conflict: { version: saved.version, value: saved.value },
    };
  }
  return { version: saved.version };
}

// `photo` is omitted from the parse, so the autosave payload can never
// write it — uploadPhotoAction/removePhotoAction own that field and set
// it from what Vercel Blob returns. Two reasons this is an omit rather
// than a validation: a hostile URL submitted here reaches the PDF
// export's headless browser (see lib/photo/photo-url.ts), and parsing a
// photo that fails validation would otherwise fail the whole save and
// freeze autosave for anyone holding a legacy photo value.
//
// Omitting it also means the write has to be field-by-field: a whole
// `personalDetails` subdocument $set would drop the stored photo along
// with it.
const personalDetailsWritableSchema = personalDetailsSchema.omit({ photo: true });

export async function savePersonalDetailsAction(
  input: PersonalDetailsInput,
  resumeId?: string,
  expectedVersion?: number,
): Promise<SectionSaveResult<"personalDetails">> {
  return saveParsed(input, resumeId, {
    section: "personalDetails",
    expectedVersion,
    schema: personalDetailsWritableSchema,
    invalid: "formInvalid",
    // Plain text, but capped on the server like the HTML fields (spec 0005,
    // AC-8): the shared schema has no maximum, so the form keeps working,
    // and the body limit is 4 MB now.
    overHtmlCap: (data) => data.summary.length > HTML_FIELD_MAX,
    toUpdate: (data) =>
      Object.fromEntries(
        Object.entries(data).map(([key, value]) => [`personalDetails.${key}`, value]),
      ) as SectionContentUpdate,
  });
}

export async function saveLinksAction(
  input: LinkEntryInput[],
  resumeId?: string,
  expectedVersion?: number,
): Promise<SectionSaveResult<"links">> {
  return saveParsed(input, resumeId, {
    section: "links",
    expectedVersion,
    schema: linksSchema,
    invalid: "formInvalid",
    // Clearing the legacy personalDetails.website in the same update is
    // what retires the read-time migration in resolveLinks. Personal-detail
    // saves no longer replace the whole subdocument (they must not touch
    // the photo), so without this a legacy resume whose links are later all
    // removed would have its old website reappear as a link on next read.
    toUpdate: (links) => ({ links, "personalDetails.website": "" }),
  });
}

export async function saveEmploymentAction(
  input: EmploymentEntryInput[],
  resumeId?: string,
  expectedVersion?: number,
): Promise<SectionSaveResult<"employment">> {
  return saveParsed(input, resumeId, {
    section: "employment",
    expectedVersion,
    schema: employmentSchema,
    invalid: "formInvalid",
    overHtmlCap: hasOverCapHtml,
    // Description is real Tiptap HTML — sanitize at the write boundary so
    // every reader (preview, PDF export) can trust what's in the DB.
    toUpdate: (data) => ({
      employment: data.map((entry) => ({ ...entry, description: sanitizeHtml(entry.description) })),
    }),
  });
}

export async function saveEducationAction(
  input: EducationEntryInput[],
  resumeId?: string,
  expectedVersion?: number,
): Promise<SectionSaveResult<"education">> {
  return saveParsed(input, resumeId, {
    section: "education",
    expectedVersion,
    schema: educationSchema,
    invalid: "formInvalid",
    overHtmlCap: hasOverCapHtml,
    toUpdate: (data) => ({
      education: data.map((entry) => ({ ...entry, description: sanitizeHtml(entry.description) })),
    }),
  });
}

export async function saveSkillsAction(
  input: SkillEntryInput[],
  resumeId?: string,
  expectedVersion?: number,
): Promise<SectionSaveResult<"skills">> {
  try {
    return await saveParsed(input, resumeId, {
      section: "skills",
      expectedVersion,
      schema: skillsSchema,
      invalid: "formInvalid",
      toUpdate: (skills) => ({ skills }),
    });
  } catch (error) {
    // Backstop only — skills-form.tsx already dedupes before this is called.
    if (error instanceof mongoose.Error.ValidationError) {
      return builderError("skillDuplicateName");
    }
    throw error;
  }
}

export async function saveLanguagesAction(
  input: LanguageEntryInput[],
  resumeId?: string,
  expectedVersion?: number,
): Promise<SectionSaveResult<"languages">> {
  return saveParsed(input, resumeId, {
    section: "languages",
    expectedVersion,
    schema: languagesSchema,
    invalid: "formInvalid",
    toUpdate: (languages) => ({ languages }),
  });
}

export async function saveCustomSectionsAction(
  input: CustomSectionInput[],
  resumeId?: string,
  expectedVersion?: number,
): Promise<SectionSaveResult<"customSections">> {
  return saveParsed(input, resumeId, {
    section: "customSections",
    expectedVersion,
    schema: customSectionsSchema,
    invalid: "formInvalid",
    overHtmlCap: hasOverCapHtml,
    toUpdate: (data) => ({
      customSections: data.map((section) => ({
        ...section,
        items: section.items.map((item) => ({
          ...item,
          description: sanitizeHtml(item.description),
        })),
      })),
    }),
  });
}

export async function saveSectionOrderAction(
  input: string[],
  resumeId?: string,
): Promise<SaveResult> {
  return saveParsed(input, resumeId, {
    schema: sectionOrderSchema,
    invalid: "sectionOrderInvalid",
    toUpdate: (sectionOrder) => ({ sectionOrder }),
  });
}

// The schema's message is a `Validation` key (spec 0012, AC-7), never sent
// as is: it is looked up here, and anything else gets the generic text.
async function resumeNameError(error: z.ZodError): Promise<string> {
  const parsed = parseValidationMessage(error.issues[0]?.message);
  if (!parsed) {
    return builderMessage("resumeNameInvalid");
  }
  const t = await getTranslations("Validation");
  return t(parsed.key, { max: parsed.max });
}

export async function saveResumeNameAction(input: string, resumeId?: string): Promise<SaveResult> {
  return saveParsed(input, resumeId, {
    schema: resumeNameSchema,
    invalid: resumeNameError,
    toUpdate: (name) => ({ name }),
  });
}

export async function saveAccentColorAction(
  input: string | null,
  resumeId?: string,
): Promise<SaveResult> {
  return saveParsed(input, resumeId, {
    schema: accentColorSchema,
    invalid: "accentColorInvalid",
    toUpdate: (accentColor) => ({ accentColor }),
  });
}

// Same direct per-click save as accentColor/templateId, not the debounced
// autosave the arrays themselves use — this is a single boolean flip.
export async function saveSkillsShowLevelAction(
  input: boolean,
  resumeId?: string,
): Promise<SaveResult> {
  return saveParsed(input, resumeId, {
    schema: z.boolean(),
    invalid: "formInvalid",
    toUpdate: (skillsShowLevel) => ({ skillsShowLevel }),
  });
}

export async function saveLanguagesShowLevelAction(
  input: boolean,
  resumeId?: string,
): Promise<SaveResult> {
  return saveParsed(input, resumeId, {
    schema: z.boolean(),
    invalid: "formInvalid",
    toUpdate: (languagesShowLevel) => ({ languagesShowLevel }),
  });
}

export async function saveTextSettingsAction(
  input: TextSettingsInput,
  resumeId?: string,
): Promise<SaveResult> {
  return saveParsed(input, resumeId, {
    schema: textSettingsSchema,
    invalid: "textSettingsInvalid",
    toUpdate: (textSettings) => ({ textSettings }),
  });
}

// The language the resume document prints in (spec 0013, AC-6). Only this
// field: the target country, the name and the user's text stay as they are.
export async function saveDocumentLanguageAction(
  input: Locale,
  resumeId?: string,
): Promise<SaveResult> {
  return saveParsed(input, resumeId, {
    schema: documentLanguageSchema,
    invalid: "documentLanguageInvalid",
    toUpdate: (documentLanguage) => ({ documentLanguage }),
  });
}

export async function saveLayoutSettingsAction(
  input: LayoutSettingsInput,
  resumeId?: string,
): Promise<SaveResult> {
  return saveParsed(input, resumeId, {
    schema: layoutSettingsSchema,
    invalid: "layoutSettingsInvalid",
    toUpdate: (layoutSettings) => ({ layoutSettings }),
  });
}

export async function saveTemplateAction(
  input: TemplateId,
  resumeId?: string,
): Promise<SaveResult> {
  return saveParsed(input, resumeId, {
    schema: templateIdSchema,
    invalid: "templateInvalid",
    toUpdate: (templateId) => ({ templateId }),
  });
}

export async function saveCoverLetterAction(
  input: CoverLetterInput,
  resumeId?: string,
  expectedVersion?: number,
): Promise<SectionSaveResult<"coverLetter">> {
  return saveParsed(input, resumeId, {
    section: "coverLetter",
    expectedVersion,
    schema: coverLetterSchema,
    invalid: "coverLetterInvalid",
    overHtmlCap: hasOverCapHtml,
    toUpdate: (data) => ({ coverLetter: { ...data, body: sanitizeHtml(data.body) } }),
  });
}

type SharingResult = {
  shareId: string | null;
  sharingEnabled: boolean;
  shareExpiresAt?: string | null;
  error?: string;
};

async function sharingFailed(key: BuilderErrorKey): Promise<SharingResult> {
  return { shareId: null, sharingEnabled: false, error: await builderMessage(key) };
}

const setSharingArgsSchema = z.object({
  enabled: z.boolean(),
  resumeId: optionalResumeIdSchema,
});

export async function setSharingAction(
  enabled: boolean,
  resumeId?: string,
): Promise<SharingResult> {
  const parsed = setSharingArgsSchema.safeParse({ enabled, resumeId });
  if (!parsed.success) {
    return sharingFailed("sharingUpdateFailed");
  }
  try {
    return await setSharing(parsed.data.enabled, parsed.data.resumeId);
  } catch (error) {
    console.error(error);
    return sharingFailed("sharingUpdateFailed");
  }
}

// Revoking one link without revoking sharing itself: the old URL 404s
// immediately, everyone the owner still means to share with gets the new
// one. Previously the only lever was turning sharing off for everybody.
export async function rotateShareLinkAction(resumeId?: string): Promise<SharingResult> {
  const parsed = optionalResumeIdSchema.safeParse(resumeId);
  if (!parsed.success) {
    return sharingFailed("shareLinkRotateFailed");
  }
  try {
    return await rotateShareLink(parsed.data);
  } catch (error) {
    console.error(error);
    return sharingFailed("shareLinkRotateFailed");
  }
}

const deletedEntryDataSchemas: Record<DeletedEntrySection, z.ZodTypeAny> = {
  employment: employmentEntrySchema,
  education: educationEntrySchema,
  skills: skillEntrySchema,
  languages: languageEntrySchema,
  links: linkEntrySchema,
  custom: customSectionItemSchema,
};

const recordDeletedEntryArgsSchema = z.object({
  section: deletedEntrySectionSchema,
  customSectionId: entryIdSchema.optional(),
  resumeId: optionalResumeIdSchema,
});

// Fire-and-forget — recording the tombstone must never block or fail the
// deletion itself, so this has no error return a caller could act on.
export async function recordDeletedEntryAction(
  section: DeletedEntrySection,
  data: unknown,
  customSectionId?: string,
  resumeId?: string,
): Promise<void> {
  const args = recordDeletedEntryArgsSchema.safeParse({ section, customSectionId, resumeId });
  if (!args.success) {
    return;
  }
  const parsed = deletedEntryDataSchemas[args.data.section].safeParse(data);
  if (!parsed.success || findOverCapHtmlField(parsed.data)) {
    return;
  }
  await recordDeletedEntry({ ...args.data, data: parsed.data });
}

export async function getRecentlyDeletedEntriesAction(resumeId?: string) {
  const parsedId = optionalResumeIdSchema.safeParse(resumeId);
  if (!parsedId.success) {
    return [];
  }
  const entries = await getRecentlyDeletedEntries(parsedId.data);
  // Mongoose's lean() _id is an ObjectId, not serializable across the
  // Server Action boundary — normalize to plain JSON-safe shapes.
  return entries.map((entry) => ({
    id: String(entry._id),
    section: entry.section as DeletedEntrySection,
    customSectionId: entry.customSectionId ?? null,
    data: entry.data,
    deletedAt: entry.deletedAt,
  }));
}

const restoreDeletedEntryArgsSchema = z.object({
  id: objectIdSchema,
  resumeId: optionalResumeIdSchema,
});

export async function restoreDeletedEntryAction(
  id: string,
  resumeId?: string,
): Promise<SaveResult> {
  const parsed = restoreDeletedEntryArgsSchema.safeParse({ id, resumeId });
  if (!parsed.success) {
    return builderError("entryRestoreFailed");
  }
  const restored = await restoreDeletedEntry(parsed.data.id, parsed.data.resumeId);
  if (!restored) {
    return builderError("entryRestoreFailed");
  }
}

// --- Multi-document dashboard ---

export type ResumeSummary = {
  id: string;
  name: string;
  templateId: TemplateId;
  updatedAt: Date;
  lastExportedAt: Date | null;
};

function toSummary(resume: {
  _id: unknown;
  name?: string;
  templateId?: TemplateId;
  updatedAt?: Date;
  lastExportedAt?: Date | null;
}): ResumeSummary {
  return {
    id: String(resume._id),
    name: resume.name || "Resume",
    templateId: resume.templateId ?? "minimal",
    updatedAt: resume.updatedAt ?? new Date(),
    lastExportedAt: resume.lastExportedAt ?? null,
  };
}

export async function listArchivedResumesAction(): Promise<ResumeSummary[]> {
  const resumes = await listArchivedResumes();
  return resumes.map(toSummary);
}

export async function createResumeAction(): Promise<{ id: string } | { error: string }> {
  try {
    const id = await createResume(await getUiLocale());
    revalidatePath("/dashboard");
    return { id };
  } catch (error) {
    console.error(error);
    return builderError("resumeCreateFailed");
  }
}

// Onboarding wizard's final step (/builder/new) — requires a signed-in
// session, established just before this by either GitHub or
// claimEmailAction's onboarding-claim provider.
export async function finishOnboardingAction(input: {
  templateId: TemplateId;
  fullName: string;
  email: string;
}): Promise<{ id: string } | { error: string }> {
  const parsed = onboardingResumeSchema.safeParse(input);
  if (!parsed.success) {
    return builderError("formInvalid");
  }

  try {
    const id = await createResumeFromOnboarding(parsed.data, await getUiLocale());
    revalidatePath("/dashboard");
    return { id };
  } catch (error) {
    console.error(error);
    return builderError("onboardingCreateFailed");
  }
}

export async function duplicateResumeAction(
  resumeId: string,
): Promise<{ id: string } | { error: string }> {
  const parsed = objectIdSchema.safeParse(resumeId);
  if (!parsed.success) {
    return builderError("resumeDuplicateFailed");
  }
  try {
    const id = await duplicateResume(parsed.data);
    revalidatePath("/dashboard");
    return { id };
  } catch (error) {
    console.error(error);
    return builderError("resumeDuplicateFailed");
  }
}

export async function renameResumeAction(resumeId: string, name: string): Promise<SaveResult> {
  const parsedId = objectIdSchema.safeParse(resumeId);
  if (!parsedId.success) {
    return builderError("resumeRenameFailed");
  }
  const parsed = resumeNameSchema.safeParse(name);
  if (!parsed.success) {
    return { error: await resumeNameError(parsed.error) };
  }
  try {
    await renameResume(parsedId.data, parsed.data);
    revalidatePath("/dashboard");
  } catch (error) {
    console.error(error);
    return builderError("resumeRenameFailed");
  }
}

export async function archiveResumeAction(resumeId: string): Promise<SaveResult> {
  const parsed = objectIdSchema.safeParse(resumeId);
  if (!parsed.success) {
    return builderError("resumeDeleteFailed");
  }
  try {
    await archiveResume(parsed.data);
    revalidatePath("/dashboard");
  } catch (error) {
    console.error(error);
    return builderError("resumeDeleteFailed");
  }
}

export async function restoreArchivedResumeAction(resumeId: string): Promise<SaveResult> {
  const parsed = objectIdSchema.safeParse(resumeId);
  if (!parsed.success) {
    return builderError("resumeRestoreFailed");
  }
  try {
    await restoreArchivedResume(parsed.data);
    revalidatePath("/dashboard");
  } catch (error) {
    console.error(error);
    return builderError("resumeRestoreFailed");
  }
}

// Spec 0009, AC-4. A builder load that claimed the anon draft for a signed
// in user calls this once (see ClearAnonDraftCookie), so later loads skip
// the claim write. Signed out, it does nothing: that visitor's draft is
// still found through the cookie. Takes no argument and returns nothing.
export async function clearAnonDraftCookie(): Promise<void> {
  if (!(await requireUser())) {
    return;
  }
  (await cookies()).delete(ANON_DRAFT_COOKIE);
}
