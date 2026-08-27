"use server";

import { saveResumeSection } from "@/lib/resume/service";
import { type PersonalDetailsInput, personalDetailsSchema } from "@/lib/validations/resume";

export type SaveResult = { error?: string } | undefined;

export async function savePersonalDetailsAction(input: PersonalDetailsInput): Promise<SaveResult> {
  const parsed = personalDetailsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form for errors." };
  }

  await saveResumeSection({ personalDetails: parsed.data });
}
