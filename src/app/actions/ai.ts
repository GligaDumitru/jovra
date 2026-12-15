"use server";

import { generateObject, generateText } from "ai";

import { AI_MODEL, isAiConfigured } from "@/lib/ai/client";
import { summarizeResumeForPrompt } from "@/lib/ai/summarize-resume";
import { consumeRateLimitForCaller } from "@/lib/rate-limit";
import { getActiveResume, resolveLinks } from "@/lib/resume/service";
import {
  AI_BULLET_MAX_CHARS,
  AI_JOB_DESCRIPTION_MAX_CHARS,
  aiBulletSchema,
  aiJobDescriptionSchema,
  coverLetterToneSchema,
  keywordGapSchema,
  resumeCritiqueSchema,
  type KeywordGap,
  type ResumeCritique,
} from "@/lib/validations/ai";
import { optionalResumeIdSchema } from "@/lib/validations/ids";
import { defaultSectionOrder, type CoverLetterTone } from "@/lib/validations/resume";

// Each tone appends one extra instruction line to the base system prompt
// below rather than replacing it.
const TONE_INSTRUCTIONS: Record<CoverLetterTone, string> = {
  direct: "Tone: direct — get straight to the point, active voice, no throat-clearing.",
  warm: "Tone: warm — personable and enthusiastic while staying professional and specific, not gushing.",
  formal: "Tone: formal — traditional and measured register, no contractions.",
  brief:
    "Tone: brief — as short as the letter can be while still making the case (2 short paragraphs, not 3-4).",
};

export type AiResult<T> = { data?: T; error?: string };

const JOB_DESCRIPTION_TOO_LONG_ERROR = `That job description is too long — trim it to ${AI_JOB_DESCRIPTION_MAX_CHARS.toLocaleString("en-US")} characters.`;

const NOT_CONFIGURED_ERROR =
  "AI features aren't configured yet (missing AI_GATEWAY_API_KEY) — see docs/REBUILD_BACKLOG.md Epic 7.";

// resumeId threaded through so these features operate on the resume open
// in the builder, not silently on the user's most-recent one once they
// have more than one.
async function loadResumeData(resumeId?: string) {
  const resume = await getActiveResume(resumeId);
  if (!resume) {
    return null;
  }
  return summarizeResumeForPrompt({
    personalDetails: resume.personalDetails,
    links: resolveLinks(resume),
    employment: resume.employment,
    education: resume.education,
    skills: resume.skills,
    customSections: resume.customSections,
    sectionOrder: resume.sectionOrder ?? defaultSectionOrder,
  });
}

export async function rewriteBulletAction(text: string): Promise<AiResult<string>> {
  // Parsed first, not just trimmed: `text` is typed `string` for the UI's
  // benefit, but a Server Action is a public endpoint that can be handed
  // anything, of any length.
  const parsed = aiBulletSchema.safeParse(text);
  if (!parsed.success) {
    return {
      error: `Trim this to ${AI_BULLET_MAX_CHARS.toLocaleString("en-US")} characters first.`,
    };
  }

  // Each call below is a model invocation billed to this account, and
  // Server Actions are callable directly rather than only through the UI.
  const limit = await consumeRateLimitForCaller("ai");
  if (!limit.allowed) {
    return { error: "Too many requests. Try again in a little while." };
  }

  if (!(await isAiConfigured())) {
    return { error: NOT_CONFIGURED_ERROR };
  }
  if (!parsed.data.trim()) {
    return { error: "Nothing to rewrite yet." };
  }

  try {
    const { text: rewritten } = await generateText({
      model: AI_MODEL,
      system:
        "You rewrite weak resume bullet points into strong, quantified, action-verb-led bullets. Return only the rewritten bullet — no preamble, no quotes, no markdown.",
      prompt: parsed.data,
    });
    return { data: rewritten.trim() };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't reach the AI provider. Try again in a moment." };
  }
}

export async function critiqueResumeAction(resumeId?: string): Promise<AiResult<ResumeCritique>> {
  const NO_RESUME = "Nothing to critique yet — fill in your resume first.";
  const parsedId = optionalResumeIdSchema.safeParse(resumeId);
  if (!parsedId.success) {
    return { error: NO_RESUME };
  }

  const limit = await consumeRateLimitForCaller("ai");
  if (!limit.allowed) {
    return { error: "Too many requests. Try again in a little while." };
  }

  if (!(await isAiConfigured())) {
    return { error: NOT_CONFIGURED_ERROR };
  }

  const data = await loadResumeData(parsedId.data);
  if (!data) {
    return { error: NO_RESUME };
  }

  try {
    const { object } = await generateObject({
      model: AI_MODEL,
      schema: resumeCritiqueSchema,
      system:
        "You are a career coach reviewing a resume. Score clarity, impact, and length from 1-10 each with one-sentence feedback, plus up to 5 concrete, specific improvement suggestions.",
      prompt: JSON.stringify(data),
    });
    return { data: object };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't reach the AI provider. Try again in a moment." };
  }
}

export async function analyzeJobDescriptionAction(
  jobDescription: string,
  resumeId?: string,
): Promise<AiResult<KeywordGap>> {
  const NO_RESUME = "Fill in your resume first.";
  const parsed = aiJobDescriptionSchema.safeParse(jobDescription);
  if (!parsed.success) {
    return { error: JOB_DESCRIPTION_TOO_LONG_ERROR };
  }
  const parsedId = optionalResumeIdSchema.safeParse(resumeId);
  if (!parsedId.success) {
    return { error: NO_RESUME };
  }

  const limit = await consumeRateLimitForCaller("ai");
  if (!limit.allowed) {
    return { error: "Too many requests. Try again in a little while." };
  }

  if (!(await isAiConfigured())) {
    return { error: NOT_CONFIGURED_ERROR };
  }
  if (!parsed.data.trim()) {
    return { error: "Paste a job description first." };
  }

  const data = await loadResumeData(parsedId.data);
  if (!data) {
    return { error: NO_RESUME };
  }

  try {
    const { object } = await generateObject({
      model: AI_MODEL,
      schema: keywordGapSchema,
      system:
        "Compare the job description's key skills/requirements against the resume content. Return matchedKeywords (skills/terms present in both) and missingKeywords (skills/terms the job description emphasizes that the resume doesn't mention). Keep each list to specific, concrete terms — not generic filler words.",
      prompt: `Resume:\n${JSON.stringify(data)}\n\nJob description:\n${parsed.data}`,
    });
    return { data: object };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't reach the AI provider. Try again in a moment." };
  }
}

export async function generateCoverLetterAction(
  jobDescription: string,
  resumeId?: string,
  tone?: CoverLetterTone,
): Promise<AiResult<string>> {
  const NO_RESUME = "Fill in your resume first — the draft is built from it.";
  const parsed = aiJobDescriptionSchema.safeParse(jobDescription);
  if (!parsed.success) {
    return { error: JOB_DESCRIPTION_TOO_LONG_ERROR };
  }
  const parsedId = optionalResumeIdSchema.safeParse(resumeId);
  if (!parsedId.success) {
    return { error: NO_RESUME };
  }
  // An unrecognised tone falls back to the base prompt rather than
  // failing the request: the tone is a refinement, and the chip that
  // produces it is cosmetic next to the letter itself.
  const validTone = coverLetterToneSchema.safeParse(tone).data;

  const limit = await consumeRateLimitForCaller("ai");
  if (!limit.allowed) {
    return { error: "Too many requests. Try again in a little while." };
  }

  if (!(await isAiConfigured())) {
    return { error: NOT_CONFIGURED_ERROR };
  }
  if (!parsed.data.trim()) {
    return { error: "Paste a job description first." };
  }

  const data = await loadResumeData(parsedId.data);
  if (!data) {
    return { error: NO_RESUME };
  }

  const baseSystem =
    "You write concise, specific cover letters (3-4 short paragraphs) grounded only in the candidate's actual resume content below — never invent experience they don't have. Return clean HTML using only <p> tags, no markdown, no preamble, no code fences.";

  try {
    const { text } = await generateText({
      model: AI_MODEL,
      system: validTone ? `${baseSystem}\n${TONE_INSTRUCTIONS[validTone]}` : baseSystem,
      prompt: `Resume:\n${JSON.stringify(data)}\n\nJob description:\n${parsed.data}`,
    });
    return { data: text.trim() };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't reach the AI provider. Try again in a moment." };
  }
}
