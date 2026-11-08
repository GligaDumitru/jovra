"use server";

import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { z } from "zod";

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
  accentColorSchema,
  type CoverLetterInput,
  coverLetterSchema,
  type CustomSectionInput,
  customSectionItemSchema,
  customSectionsSchema,
  type DeletedEntrySection,
  type EducationEntryInput,
  educationEntrySchema,
  educationSchema,
  type EmploymentEntryInput,
  employmentEntrySchema,
  employmentSchema,
  type LanguageEntryInput,
  languageEntrySchema,
  languagesSchema,
  type LayoutSettingsInput,
  layoutSettingsSchema,
  type LinkEntryInput,
  linkEntrySchema,
  linksSchema,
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
// resume-id-context.tsx). Omitted, it's the legacy single-document
// behavior; when present but not owned by the caller, saveResumeSection
// returns null and these surface that as a real error.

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
  const parsed = personalDetailsWritableSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  const fields = Object.fromEntries(
    Object.entries(parsed.data).map(([key, value]) => [`personalDetails.${key}`, value]),
  ) as ResumeSectionUpdate;

  const saved = await saveResumeSection(fields, resumeId, expectedUpdatedAt);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveLinksAction(
  input: LinkEntryInput[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const parsed = linksSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  // Clearing the legacy personalDetails.website in the same update is
  // what retires the read-time migration in resolveLinks. Personal-detail
  // saves no longer replace the whole subdocument (they must not touch
  // the photo), so without this a legacy resume whose links are later all
  // removed would have its old website reappear as a link on next read.
  const saved = await saveResumeSection(
    { links: parsed.data, "personalDetails.website": "" },
    resumeId,
    expectedUpdatedAt,
  );
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveEmploymentAction(
  input: EmploymentEntryInput[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const parsed = employmentSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  // Description is real Tiptap HTML — sanitize at the write boundary so
  // every reader (preview, PDF export) can trust what's in the DB.
  const employment = parsed.data.map((entry) => ({
    ...entry,
    description: sanitizeHtml(entry.description),
  }));
  const saved = await saveResumeSection({ employment }, resumeId, expectedUpdatedAt);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveEducationAction(
  input: EducationEntryInput[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const parsed = educationSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  const education = parsed.data.map((entry) => ({
    ...entry,
    description: sanitizeHtml(entry.description),
  }));
  const saved = await saveResumeSection({ education }, resumeId, expectedUpdatedAt);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveSkillsAction(
  input: SkillEntryInput[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const parsed = skillsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  try {
    const saved = await saveResumeSection({ skills: parsed.data }, resumeId, expectedUpdatedAt);
    if (!saved) {
      return { error: "That resume could no longer be found." };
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
  const parsed = languagesSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  const saved = await saveResumeSection({ languages: parsed.data }, resumeId, expectedUpdatedAt);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveCustomSectionsAction(
  input: CustomSectionInput[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const parsed = customSectionsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  const customSections = parsed.data.map((section) => ({
    ...section,
    items: section.items.map((item) => ({ ...item, description: sanitizeHtml(item.description) })),
  }));
  const saved = await saveResumeSection({ customSections }, resumeId, expectedUpdatedAt);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveSectionOrderAction(
  input: string[],
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const parsed = sectionOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the section order." };
  }

  const saved = await saveResumeSection({ sectionOrder: parsed.data }, resumeId, expectedUpdatedAt);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveResumeNameAction(input: string, resumeId?: string): Promise<SaveResult> {
  const parsed = resumeNameSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid name." };
  }

  const saved = await saveResumeSection({ name: parsed.data }, resumeId);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString() };
}

export async function saveAccentColorAction(
  input: string | null,
  resumeId?: string,
): Promise<SaveResult> {
  const parsed = accentColorSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Use a hex color like #2563eb." };
  }

  const saved = await saveResumeSection({ accentColor: parsed.data }, resumeId);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString() };
}

// Same direct per-click save as accentColor/templateId, not the debounced
// autosave the arrays themselves use — this is a single boolean flip.
export async function saveSkillsShowLevelAction(
  input: boolean,
  resumeId?: string,
): Promise<SaveResult> {
  const saved = await saveResumeSection({ skillsShowLevel: input }, resumeId);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString() };
}

export async function saveLanguagesShowLevelAction(
  input: boolean,
  resumeId?: string,
): Promise<SaveResult> {
  const saved = await saveResumeSection({ languagesShowLevel: input }, resumeId);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString() };
}

export async function saveTextSettingsAction(
  input: TextSettingsInput,
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const parsed = textSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the text settings." };
  }

  const saved = await saveResumeSection({ textSettings: parsed.data }, resumeId, expectedUpdatedAt);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveLayoutSettingsAction(
  input: LayoutSettingsInput,
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const parsed = layoutSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the layout settings." };
  }

  const saved = await saveResumeSection(
    { layoutSettings: parsed.data },
    resumeId,
    expectedUpdatedAt,
  );
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString(), conflict: saved.conflict };
}

export async function saveTemplateAction(
  input: TemplateId,
  resumeId?: string,
): Promise<SaveResult> {
  const parsed = templateIdSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Invalid template." };
  }

  const saved = await saveResumeSection({ templateId: parsed.data }, resumeId);
  if (!saved) {
    return { error: "That resume could no longer be found." };
  }
  return { updatedAt: saved.updatedAt.toISOString() };
}

export async function saveCoverLetterAction(
  input: CoverLetterInput,
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const parsed = coverLetterSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the cover letter for errors." };
  }

  const saved = await saveResumeSection(
    { coverLetter: { ...parsed.data, body: sanitizeHtml(parsed.data.body) } },
    resumeId,
    expectedUpdatedAt,
  );
  if (!saved) {
    return { error: "That resume could no longer be found." };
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

export async function setSharingAction(
  enabled: boolean,
  resumeId?: string,
): Promise<SharingResult> {
  try {
    return await setSharing(enabled, resumeId);
  } catch (error) {
    console.error(error);
    return { shareId: null, sharingEnabled: false, error: "Couldn't update sharing." };
  }
}

// Revoking one link without revoking sharing itself: the old URL 404s
// immediately, everyone the owner still means to share with gets the new
// one. Previously the only lever was turning sharing off for everybody.
export async function rotateShareLinkAction(resumeId?: string): Promise<SharingResult> {
  try {
    return await rotateShareLink(resumeId);
  } catch (error) {
    console.error(error);
    return { shareId: null, sharingEnabled: false, error: "Couldn't create a new link." };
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
export async function recordDeletedEntryAction(
  section: DeletedEntrySection,
  data: unknown,
  customSectionId?: string,
  resumeId?: string,
): Promise<void> {
  const parsed = deletedEntryDataSchemas[section].safeParse(data);
  if (!parsed.success) {
    return;
  }
  await recordDeletedEntry({ section, data: parsed.data, customSectionId, resumeId });
}

export async function getRecentlyDeletedEntriesAction(resumeId?: string) {
  const entries = await getRecentlyDeletedEntries(resumeId);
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

export async function restoreDeletedEntryAction(
  id: string,
  resumeId?: string,
): Promise<SaveResult> {
  const restored = await restoreDeletedEntry(id, resumeId);
  if (!restored) {
    return { error: "That item can no longer be restored." };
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
  const parsed = z
    .object({
      templateId: templateIdSchema,
      fullName: z.string().trim().max(120),
      email: z.union([z.literal(""), z.email()]),
    })
    .safeParse(input);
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
  try {
    const id = await duplicateResume(resumeId);
    revalidatePath("/dashboard");
    return { id };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't duplicate that resume." };
  }
}

export async function renameResumeAction(resumeId: string, name: string): Promise<SaveResult> {
  const parsed = resumeNameSchema.safeParse(name);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid name." };
  }
  try {
    await renameResume(resumeId, parsed.data);
    revalidatePath("/dashboard");
  } catch (error) {
    console.error(error);
    return { error: "Couldn't rename that resume." };
  }
}

export async function archiveResumeAction(resumeId: string): Promise<SaveResult> {
  try {
    await archiveResume(resumeId);
    revalidatePath("/dashboard");
  } catch (error) {
    console.error(error);
    return { error: "Couldn't delete that resume." };
  }
}

export async function restoreArchivedResumeAction(resumeId: string): Promise<SaveResult> {
  try {
    await restoreArchivedResume(resumeId);
    revalidatePath("/dashboard");
  } catch (error) {
    console.error(error);
    return { error: "Couldn't restore that resume." };
  }
}
