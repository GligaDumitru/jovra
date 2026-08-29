"use server";

import { z } from "zod";

import {
  getRecentlyDeletedEntries,
  recordDeletedEntry,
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

export type SaveResult = { error?: string } | undefined;

export async function savePersonalDetailsAction(input: PersonalDetailsInput): Promise<SaveResult> {
  const parsed = personalDetailsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  await saveResumeSection({ personalDetails: parsed.data });
}

export async function saveLinksAction(input: LinkEntryInput[]): Promise<SaveResult> {
  const parsed = linksSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  await saveResumeSection({ links: parsed.data });
}

export async function saveEmploymentAction(input: EmploymentEntryInput[]): Promise<SaveResult> {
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
  await saveResumeSection({ employment });
}

export async function saveEducationAction(input: EducationEntryInput[]): Promise<SaveResult> {
  const parsed = educationSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  const education = parsed.data.map((entry) => ({
    ...entry,
    description: sanitizeHtml(entry.description),
  }));
  await saveResumeSection({ education });
}

export async function saveSkillsAction(input: SkillEntryInput[]): Promise<SaveResult> {
  const parsed = skillsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  await saveResumeSection({ skills: parsed.data });
}

export async function saveLanguagesAction(input: LanguageEntryInput[]): Promise<SaveResult> {
  const parsed = languagesSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  await saveResumeSection({ languages: parsed.data });
}

export async function saveCustomSectionsAction(input: CustomSectionInput[]): Promise<SaveResult> {
  const parsed = customSectionsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  const customSections = parsed.data.map((section) => ({
    ...section,
    items: section.items.map((item) => ({ ...item, description: sanitizeHtml(item.description) })),
  }));
  await saveResumeSection({ customSections });
}

export async function saveSectionOrderAction(input: string[]): Promise<SaveResult> {
  const parsed = sectionOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the section order." };
  }

  await saveResumeSection({ sectionOrder: parsed.data });
}

export async function saveResumeNameAction(input: string): Promise<SaveResult> {
  const parsed = resumeNameSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid name." };
  }

  await saveResumeSection({ name: parsed.data });
}

export async function saveAccentColorAction(input: string | null): Promise<SaveResult> {
  const parsed = accentColorSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Use a hex color like #2563eb." };
  }

  await saveResumeSection({ accentColor: parsed.data });
}

export async function saveTextSettingsAction(input: TextSettingsInput): Promise<SaveResult> {
  const parsed = textSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the text settings." };
  }

  await saveResumeSection({ textSettings: parsed.data });
}

export async function saveLayoutSettingsAction(input: LayoutSettingsInput): Promise<SaveResult> {
  const parsed = layoutSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the layout settings." };
  }

  await saveResumeSection({ layoutSettings: parsed.data });
}

export async function saveTemplateAction(input: TemplateId): Promise<SaveResult> {
  const parsed = templateIdSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Invalid template." };
  }

  await saveResumeSection({ templateId: parsed.data });
}

export async function saveCoverLetterAction(input: CoverLetterInput): Promise<SaveResult> {
  const parsed = coverLetterSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the cover letter for errors." };
  }

  await saveResumeSection({
    coverLetter: { ...parsed.data, body: sanitizeHtml(parsed.data.body) },
  });
}

export async function setSharingAction(
  enabled: boolean,
): Promise<{ shareId: string | null; sharingEnabled: boolean; error?: string }> {
  try {
    return await setSharing(enabled);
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
): Promise<void> {
  const parsed = deletedEntryDataSchemas[section].safeParse(data);
  if (!parsed.success) {
    return;
  }
  await recordDeletedEntry({ section, data: parsed.data, customSectionId });
}

export async function getRecentlyDeletedEntriesAction() {
  const entries = await getRecentlyDeletedEntries();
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

export async function restoreDeletedEntryAction(id: string): Promise<SaveResult> {
  const restored = await restoreDeletedEntry(id);
  if (!restored) {
    return { error: "That item can no longer be restored." };
  }
}
