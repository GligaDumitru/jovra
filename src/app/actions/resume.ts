"use server";

import mongoose from "mongoose";
import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import { requireUser } from "@/lib/auth/dal";
import { RateLimitedError } from "@/lib/rate-limit";
import { ANON_DRAFT_COOKIE } from "@/lib/resume/anon-cookie";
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
  type ResumeSectionUpdate,
  rotateShareLink,
  saveResumeSection,
  setSharing,
} from "@/lib/resume/service";
import { sanitizeHtml } from "@/lib/sanitize-html";
import {
  entryIdSchema,
  expectedUpdatedAtSchema,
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

// `updatedAt`/`conflict` back stale-write detection — only populated by the
// content-bearing autosave actions below, not the direct single-value
// saves (template/accent-color/level-toggles), where last-write-wins is fine.
export type SaveResult = { error?: string; updatedAt?: string; conflict?: boolean } | undefined;

// Every save action below takes an optional trailing `resumeId` (see
// resume-id-context.tsx). A signed in caller must send it: without one,
// or with one they do not own or that is archived, saveResumeSection
// returns null and these surface that as a real error. An anon caller
// writes to their one draft and the id is ignored.
//
// Server actions are public endpoints and TypeScript types are not checked
// at runtime, so every argument is parsed here before anything else runs.
// A bad argument gets the action's normal error result, never a throw.
const NOT_FOUND = "That resume could no longer be found.";
const TOO_MANY_REQUESTS = "Too many requests. Try again in a little while.";

// saveResumeSection with both of its refusals as this file's error result:
// no resume the caller may write to, and an anon caller whose new draft the
// anon draft limit refused (a throw in the service, since its return value
// is the document). Any other throw is a real failure and stays one.
async function saveSection(
  ...args: Parameters<typeof saveResumeSection>
): Promise<{ error: string } | NonNullable<Awaited<ReturnType<typeof saveResumeSection>>>> {
  try {
    return (await saveResumeSection(...args)) ?? { error: NOT_FOUND };
  } catch (error) {
    if (error instanceof RateLimitedError) {
      return { error: TOO_MANY_REQUESTS };
    }
    throw error;
  }
}

const saveTargetSchema = z.object({
  resumeId: optionalResumeIdSchema,
  expectedUpdatedAt: expectedUpdatedAtSchema,
});

// A list over its SECTION_CAPS limit gets a message naming the limit, so
// the person knows why the save was refused; any other parse failure keeps
// the action's own generic message.
async function invalidInputError(error: z.ZodError, fallback: string): Promise<string> {
  const overCap = error.issues.find(
    (issue) => issue.code === "too_big" && issue.origin === "array",
  );
  if (!overCap || overCap.code !== "too_big") {
    return fallback;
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

function parseSaveTarget(resumeId: unknown, expectedUpdatedAt?: unknown) {
  const parsed = saveTargetSchema.safeParse({ resumeId, expectedUpdatedAt });
  return parsed.success ? parsed.data : null;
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
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId, expectedUpdatedAt);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = personalDetailsWritableSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }
  // Plain text, but capped on the server like the HTML fields (spec 0005,
  // AC-8): the shared schema has no maximum, so the form keeps working, and
  // the body limit is 4 MB now.
  if (parsed.data.summary.length > HTML_FIELD_MAX) {
    return { error: await htmlTooLongError() };
  }

  const fields = Object.fromEntries(
    Object.entries(parsed.data).map(([key, value]) => [`personalDetails.${key}`, value]),
  ) as ResumeSectionUpdate;

  const saved = await saveSection(fields, target.resumeId, target.expectedUpdatedAt);
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveLinksAction(
  input: LinkEntryInput[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId, expectedUpdatedAt);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = linksSchema.safeParse(input);
  if (!parsed.success) {
    return { error: await invalidInputError(parsed.error, "Check the form for errors.") };
  }

  // Clearing the legacy personalDetails.website in the same update is
  // what retires the read-time migration in resolveLinks. Personal-detail
  // saves no longer replace the whole subdocument (they must not touch
  // the photo), so without this a legacy resume whose links are later all
  // removed would have its old website reappear as a link on next read.
  const saved = await saveSection(
    { links: parsed.data, "personalDetails.website": "" },
    target.resumeId,
    target.expectedUpdatedAt,
  );
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveEmploymentAction(
  input: EmploymentEntryInput[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId, expectedUpdatedAt);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = employmentSchema.safeParse(input);
  if (!parsed.success) {
    return { error: await invalidInputError(parsed.error, "Check the form for errors.") };
  }
  if (findOverCapHtmlField(parsed.data)) {
    return { error: await htmlTooLongError() };
  }

  // Description is real Tiptap HTML — sanitize at the write boundary so
  // every reader (preview, PDF export) can trust what's in the DB.
  const employment = parsed.data.map((entry) => ({
    ...entry,
    description: sanitizeHtml(entry.description),
  }));
  const saved = await saveSection({ employment }, target.resumeId, target.expectedUpdatedAt);
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveEducationAction(
  input: EducationEntryInput[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId, expectedUpdatedAt);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = educationSchema.safeParse(input);
  if (!parsed.success) {
    return { error: await invalidInputError(parsed.error, "Check the form for errors.") };
  }
  if (findOverCapHtmlField(parsed.data)) {
    return { error: await htmlTooLongError() };
  }

  const education = parsed.data.map((entry) => ({
    ...entry,
    description: sanitizeHtml(entry.description),
  }));
  const saved = await saveSection({ education }, target.resumeId, target.expectedUpdatedAt);
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveSkillsAction(
  input: SkillEntryInput[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId, expectedUpdatedAt);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = skillsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: await invalidInputError(parsed.error, "Check the form for errors.") };
  }

  try {
    const saved = await saveSection(
      { skills: parsed.data },
      target.resumeId,
      target.expectedUpdatedAt,
    );
    if ("error" in saved) {
      return saved;
    }
    return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
  } catch (error) {
    // Backstop only — skills-form.tsx already dedupes before this is called.
    if (error instanceof mongoose.Error.ValidationError) {
      return { error: "You already have a skill with that name." };
    }
    throw error;
  }
}

export async function saveLanguagesAction(
  input: LanguageEntryInput[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId, expectedUpdatedAt);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = languagesSchema.safeParse(input);
  if (!parsed.success) {
    return { error: await invalidInputError(parsed.error, "Check the form for errors.") };
  }

  const saved = await saveSection(
    { languages: parsed.data },
    target.resumeId,
    target.expectedUpdatedAt,
  );
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveCustomSectionsAction(
  input: CustomSectionInput[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId, expectedUpdatedAt);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = customSectionsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: await invalidInputError(parsed.error, "Check the form for errors.") };
  }
  if (findOverCapHtmlField(parsed.data)) {
    return { error: await htmlTooLongError() };
  }

  const customSections = parsed.data.map((section) => ({
    ...section,
    items: section.items.map((item) => ({ ...item, description: sanitizeHtml(item.description) })),
  }));
  const saved = await saveSection({ customSections }, target.resumeId, target.expectedUpdatedAt);
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveSectionOrderAction(
  input: string[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId, expectedUpdatedAt);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = sectionOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { error: await invalidInputError(parsed.error, "Check the section order.") };
  }

  const saved = await saveSection(
    { sectionOrder: parsed.data },
    target.resumeId,
    target.expectedUpdatedAt,
  );
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveResumeNameAction(input: string, resumeId?: string): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = resumeNameSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid name." };
  }

  const saved = await saveSection({ name: parsed.data }, target.resumeId);
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString() };
}

export async function saveAccentColorAction(
  input: string | null,
  resumeId?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = accentColorSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Use a hex color like #2563eb." };
  }

  const saved = await saveSection({ accentColor: parsed.data }, target.resumeId);
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString() };
}

// Same direct per-click save as accentColor/templateId, not the debounced
// autosave the arrays themselves use — this is a single boolean flip.
export async function saveSkillsShowLevelAction(
  input: boolean,
  resumeId?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = z.boolean().safeParse(input);
  if (!parsed.success) {
    return { error: NOT_FOUND };
  }
  const saved = await saveSection({ skillsShowLevel: parsed.data }, target.resumeId);
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString() };
}

export async function saveLanguagesShowLevelAction(
  input: boolean,
  resumeId?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = z.boolean().safeParse(input);
  if (!parsed.success) {
    return { error: NOT_FOUND };
  }
  const saved = await saveSection({ languagesShowLevel: parsed.data }, target.resumeId);
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString() };
}

export async function saveTextSettingsAction(
  input: TextSettingsInput,
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId, expectedUpdatedAt);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = textSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the text settings." };
  }

  const saved = await saveSection(
    { textSettings: parsed.data },
    target.resumeId,
    target.expectedUpdatedAt,
  );
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveLayoutSettingsAction(
  input: LayoutSettingsInput,
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId, expectedUpdatedAt);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = layoutSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the layout settings." };
  }

  const saved = await saveSection(
    { layoutSettings: parsed.data },
    target.resumeId,
    target.expectedUpdatedAt,
  );
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveTemplateAction(
  input: TemplateId,
  resumeId?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = templateIdSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Invalid template." };
  }

  const saved = await saveSection({ templateId: parsed.data }, target.resumeId);
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString() };
}

export async function saveCoverLetterAction(
  input: CoverLetterInput,
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const target = parseSaveTarget(resumeId, expectedUpdatedAt);
  if (!target) {
    return { error: NOT_FOUND };
  }
  const parsed = coverLetterSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the cover letter for errors." };
  }
  if (findOverCapHtmlField(parsed.data)) {
    return { error: await htmlTooLongError() };
  }

  const saved = await saveSection(
    { coverLetter: { ...parsed.data, body: sanitizeHtml(parsed.data.body) } },
    target.resumeId,
    target.expectedUpdatedAt,
  );
  if ("error" in saved) {
    return saved;
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

type SharingResult = {
  shareId: string | null;
  sharingEnabled: boolean;
  shareExpiresAt?: string | null;
  updatedAt?: string;
  error?: string;
};

const setSharingArgsSchema = z.object({
  enabled: z.boolean(),
  resumeId: optionalResumeIdSchema,
});

export async function setSharingAction(
  enabled: boolean,
  resumeId?: string,
): Promise<SharingResult> {
  const failed = { shareId: null, sharingEnabled: false, error: "Couldn't update sharing." };
  const parsed = setSharingArgsSchema.safeParse({ enabled, resumeId });
  if (!parsed.success) {
    return failed;
  }
  try {
    return await setSharing(parsed.data.enabled, parsed.data.resumeId);
  } catch (error) {
    console.error(error);
    return failed;
  }
}

// Revoking one link without revoking sharing itself: the old URL 404s
// immediately, everyone the owner still means to share with gets the new
// one. Previously the only lever was turning sharing off for everybody.
export async function rotateShareLinkAction(resumeId?: string): Promise<SharingResult> {
  const failed = { shareId: null, sharingEnabled: false, error: "Couldn't create a new link." };
  const parsed = optionalResumeIdSchema.safeParse(resumeId);
  if (!parsed.success) {
    return failed;
  }
  try {
    return await rotateShareLink(parsed.data);
  } catch (error) {
    console.error(error);
    return failed;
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

// Fire-and-forget — recording the tombstone must never block or fail the
// deletion itself, so this has no error return a caller could act on.
const recordDeletedEntryArgsSchema = z.object({
  section: deletedEntrySectionSchema,
  customSectionId: entryIdSchema.optional(),
  resumeId: optionalResumeIdSchema,
});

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
  const cannotRestore = { error: "That item can no longer be restored." };
  const parsed = restoreDeletedEntryArgsSchema.safeParse({ id, resumeId });
  if (!parsed.success) {
    return cannotRestore;
  }
  const restored = await restoreDeletedEntry(parsed.data.id, parsed.data.resumeId);
  if (!restored) {
    return cannotRestore;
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
    const id = await createResume();
    revalidatePath("/dashboard");
    return { id };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't create a new resume." };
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
    return { error: "Check the form for errors." };
  }

  try {
    const id = await createResumeFromOnboarding(parsed.data);
    revalidatePath("/dashboard");
    return { id };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't create your resume." };
  }
}

export async function duplicateResumeAction(
  resumeId: string,
): Promise<{ id: string } | { error: string }> {
  const parsed = objectIdSchema.safeParse(resumeId);
  if (!parsed.success) {
    return { error: "Couldn't duplicate that resume." };
  }
  try {
    const id = await duplicateResume(parsed.data);
    revalidatePath("/dashboard");
    return { id };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't duplicate that resume." };
  }
}

export async function renameResumeAction(resumeId: string, name: string): Promise<SaveResult> {
  const parsedId = objectIdSchema.safeParse(resumeId);
  if (!parsedId.success) {
    return { error: "Couldn't rename that resume." };
  }
  const parsed = resumeNameSchema.safeParse(name);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid name." };
  }
  try {
    await renameResume(parsedId.data, parsed.data);
    revalidatePath("/dashboard");
  } catch (error) {
    console.error(error);
    return { error: "Couldn't rename that resume." };
  }
}

export async function archiveResumeAction(resumeId: string): Promise<SaveResult> {
  const parsed = objectIdSchema.safeParse(resumeId);
  if (!parsed.success) {
    return { error: "Couldn't delete that resume." };
  }
  try {
    await archiveResume(parsed.data);
    revalidatePath("/dashboard");
  } catch (error) {
    console.error(error);
    return { error: "Couldn't delete that resume." };
  }
}

export async function restoreArchivedResumeAction(resumeId: string): Promise<SaveResult> {
  const parsed = objectIdSchema.safeParse(resumeId);
  if (!parsed.success) {
    return { error: "Couldn't restore that resume." };
  }
  try {
    await restoreArchivedResume(parsed.data);
    revalidatePath("/dashboard");
  } catch (error) {
    console.error(error);
    return { error: "Couldn't restore that resume." };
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
