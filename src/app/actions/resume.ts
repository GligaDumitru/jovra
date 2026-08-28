"use server";

import { saveResumeSection, setSharing } from "@/lib/resume/service";
import { sanitizeHtml } from "@/lib/sanitize-html";
import {
  type CoverLetterInput,
  type CustomSectionInput,
  type EducationEntryInput,
  type EmploymentEntryInput,
  type LinkEntryInput,
  type PersonalDetailsInput,
  type SkillEntryInput,
  type TemplateId,
  coverLetterSchema,
  customSectionsSchema,
  educationSchema,
  employmentSchema,
  linksSchema,
  personalDetailsSchema,
  sectionOrderSchema,
  skillsSchema,
  templateIdSchema,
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

  await saveResumeSection({ employment: parsed.data });
}

export async function saveEducationAction(input: EducationEntryInput[]): Promise<SaveResult> {
  const parsed = educationSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  await saveResumeSection({ education: parsed.data });
}

export async function saveSkillsAction(input: SkillEntryInput[]): Promise<SaveResult> {
  const parsed = skillsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  await saveResumeSection({ skills: parsed.data });
}

export async function saveCustomSectionsAction(input: CustomSectionInput[]): Promise<SaveResult> {
  const parsed = customSectionsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  await saveResumeSection({ customSections: parsed.data });
}

export async function saveSectionOrderAction(input: string[]): Promise<SaveResult> {
  const parsed = sectionOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the section order." };
  }

  await saveResumeSection({ sectionOrder: parsed.data });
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
