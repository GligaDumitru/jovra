import { z } from "zod";

import { COVER_LETTER_TONES } from "@/lib/validations/resume";

// Every AI action is a model invocation billed to this deployment, and
// Server Actions are callable directly rather than only through the UI.
// The per-caller rate limit (20/hour) bounds how *many* calls there are;
// without a size bound it does not bound what they cost — 20 calls a
// million characters each is ~5M input tokens an hour per account, and
// a new account is free to make. These caps sit far above anything the
// UI produces and far below a cost lever.
//
// The bullet rewrite is sent the whole description field as plain text,
// whose own on-screen counter sits at SOFT_TEXT_LIMIT (2,000), so five
// times that is generous. Job descriptions are pasted from adverts and
// run long; this matches the 20,000 HTML_FIELD_MAX cap on a cover letter body.
export const AI_BULLET_MAX_CHARS = 10_000;
export const AI_JOB_DESCRIPTION_MAX_CHARS = 20_000;

export const aiBulletSchema = z.string().max(AI_BULLET_MAX_CHARS);
export const aiJobDescriptionSchema = z.string().max(AI_JOB_DESCRIPTION_MAX_CHARS);

// An unvalidated tone indexed TONE_INSTRUCTIONS directly. A miss yielded
// undefined and an unknown key like "__proto__" an object that stringifies
// harmlessly, so it was never exploitable — but validating costs nothing
// and makes the prompt construction total.
export const coverLetterToneSchema = z.enum(COVER_LETTER_TONES);

export const resumeCritiqueSchema = z.object({
  clarity: z.object({ score: z.number().min(1).max(10), feedback: z.string() }),
  impact: z.object({ score: z.number().min(1).max(10), feedback: z.string() }),
  length: z.object({ score: z.number().min(1).max(10), feedback: z.string() }),
  suggestions: z.array(z.string()).max(5),
});

export type ResumeCritique = z.infer<typeof resumeCritiqueSchema>;

export const keywordGapSchema = z.object({
  matchedKeywords: z.array(z.string()).max(20),
  missingKeywords: z.array(z.string()).max(20),
});

export type KeywordGap = z.infer<typeof keywordGapSchema>;

// A deliberately separate, looser shape from validations/resume.ts's own
// schemas — those require an `id` on every entry (nothing for the model
// to invent) and carry fields with no sensible extraction target (photo,
// locale, showDateOfBirth). Every leaf defaults to "" / false / [] so a
// field the model omits still produces a real value, and every
// downstream consumer can assume the key is always present.
export const importedResumeSchema = z.object({
  personalDetails: z.object({
    fullName: z.string().default(""),
    headline: z.string().default(""),
    email: z.string().default(""),
    phone: z.string().default(""),
    location: z.string().default(""),
    summary: z.string().default(""),
    nationality: z.string().default(""),
  }),
  links: z
    .array(
      z.object({
        label: z.string().default(""),
        url: z.string().default(""),
        type: z.enum(["linkedin", "portfolio", "other"]).default("other"),
      }),
    )
    .default([]),
  employment: z
    .array(
      z.object({
        company: z.string().default(""),
        title: z.string().default(""),
        location: z.string().default(""),
        startDate: z.string().default(""),
        endDate: z.string().default(""),
        current: z.boolean().default(false),
        description: z.string().default(""),
      }),
    )
    .default([]),
  education: z
    .array(
      z.object({
        school: z.string().default(""),
        degree: z.string().default(""),
        field: z.string().default(""),
        startDate: z.string().default(""),
        endDate: z.string().default(""),
        current: z.boolean().default(false),
        description: z.string().default(""),
      }),
    )
    .default([]),
  skills: z.array(z.object({ name: z.string().default("") })).default([]),
  languages: z.array(z.object({ name: z.string().default("") })).default([]),
  // Anything real that doesn't fit employment/education/skills/languages
  // — certifications, projects, awards — one custom section per category.
  customSections: z
    .array(
      z.object({
        title: z.string().default(""),
        items: z
          .array(
            z.object({
              heading: z.string().default(""),
              subheading: z.string().default(""),
              dateRange: z.string().default(""),
              description: z.string().default(""),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
});

export type ImportedResume = z.infer<typeof importedResumeSchema>;
