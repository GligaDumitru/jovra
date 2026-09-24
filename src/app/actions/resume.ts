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
  saveResumeSection,
  setSharing,
} from "@/lib/resume/service";
import { sanitizeHtml } from "@/lib/sanitize-html";
import {
  type CoverLetterInput,
  type CustomSectionInput,
  type DeletedEntrySection,
  type EducationEntryInput,
  type EmploymentEntryInput,
  type LanguageEntryInput,
  type LayoutSettingsInput,
  type LinkEntryInput,
  type PersonalDetailsInput,
  type SkillEntryInput,
  type TemplateId,
  type TextSettingsInput,
  accentColorSchema,
  coverLetterSchema,
  customSectionItemSchema,
  customSectionsSchema,
  educationEntrySchema,
  educationSchema,
  employmentEntrySchema,
  employmentSchema,
  languageEntrySchema,
  languagesSchema,
  layoutSettingsSchema,
  linkEntrySchema,
  linksSchema,
  personalDetailsSchema,
  resumeNameSchema,
  sectionOrderSchema,
  skillEntrySchema,
  skillsSchema,
  templateIdSchema,
  textSettingsSchema,
} from "@/lib/validations/resume";

// `updatedAt`/`conflict` back stale-write detection (PRD §6.11) — only
// populated by the content-bearing autosave actions below (the ones a user
// can lose real typed work from), not the direct single-value saves
// (template/accent-color/level-toggles) where last-write-wins has no real
// content-loss risk worth the extra plumbing.
export type SaveResult = { error?: string; updatedAt?: string; conflict?: boolean } | undefined;

// Epic 7 — every save action below takes an optional trailing `resumeId`,
// threaded through from useResumeId() at each call site (see
// resume-id-context.tsx). Omitted, it's the legacy single-document
// behavior every one of these already had; when a resumeId is present but
// doesn't resolve to a resume the caller actually owns, saveResumeSection
// returns null (no upsert on that path) and these surface that as a real
// error rather than silently no-op'ing.
export async function savePersonalDetailsAction(
  input: PersonalDetailsInput,
  resumeId?: string,
  expectedUpdatedAt?: string,
): Promise<SaveResult> {
  const parsed = personalDetailsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  const saved = await saveResumeSection(
    { personalDetails: parsed.data },
    resumeId,
    expectedUpdatedAt,
  );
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

  const saved = await saveResumeSection({ links: parsed.data }, resumeId, expectedUpdatedAt);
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

  // Description is real Tiptap HTML now (Epic 17c), not a plain string —
  // sanitize at the same write boundary saveCoverLetterAction already uses,
  // so every future reader (preview, PDF export) trusts what's in the DB.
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
    // Backstop only — skills-form.tsx already dedupes case-insensitively
    // before this is ever called, so this should be unreachable in normal
    // use (see Resume.ts's own comment on the skills path's validator).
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

// Skill/language level display toggles (resume.io-style redesign) — same
// direct per-click save as accentColor/templateId, not the debounced
// autosave the skills/languages arrays themselves use, since each is a
// single boolean flip, not free-typed content.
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

export async function setSharingAction(
  enabled: boolean,
  resumeId?: string,
): Promise<{
  shareId: string | null;
  sharingEnabled: boolean;
  updatedAt?: string;
  error?: string;
}> {
  try {
    return await setSharing(enabled, resumeId);
  } catch (error) {
    console.error(error);
    return { shareId: null, sharingEnabled: false, error: "Couldn't update sharing." };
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

// Fire-and-forget from the caller's side (see use-undoable-remove.ts's
// onExpire) — recording the tombstone must never block or fail the actual
// deletion the user asked for, so this deliberately has no error return
// path a form component could act on.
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
  // Normalized to plain JSON-safe shapes before crossing the Server Action
  // boundary — Mongoose's lean() _id is an ObjectId instance, which isn't a
  // serializable React Server Action return type.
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

// --- Multi-document dashboard (Epic 7) ---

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
