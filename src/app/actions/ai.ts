"use server";

import { generateObject, generateText } from "ai";

import type { Locale } from "@/i18n/locales";
import { chargeAi } from "@/lib/ai/charge";
import { AI_MODEL, isAiConfigured } from "@/lib/ai/client";
import { classifyAiError } from "@/lib/ai/errors";
import {
  AI_BULLET_OUTPUT_MAX_CHARS,
  AI_MAX_OUTPUT_TOKENS,
  AI_MAX_RETRIES,
  AI_NO_THINKING,
  AI_TIMEOUT_MS,
} from "@/lib/ai/limits";
import { languageInstruction, UNTRUSTED_DATA_RULE, wrapUntrusted } from "@/lib/ai/prompt";
import { summarizeResumeForPrompt } from "@/lib/ai/summarize-resume";
import { requireUser } from "@/lib/auth/dal";
import { logSecurityEvent, type AiFeature } from "@/lib/auth/security-log";
import { getAiMessages, type AiMessage } from "@/lib/i18n/ai-messages";
import { getUiLocale } from "@/lib/i18n/ui-locale";
import { getActiveResume } from "@/lib/resume/service";
import { htmlToPlainText } from "@/lib/rich-text";
import { sanitizeHtml } from "@/lib/sanitize-html";
import {
  aiBulletSchema,
  aiJobDescriptionSchema,
  coverLetterToneSchema,
  keywordGapSchema,
  resumeCritiqueSchema,
  type KeywordGap,
  type ResumeCritique,
} from "@/lib/validations/ai";
import { optionalResumeIdSchema } from "@/lib/validations/ids";
import {
  defaultSectionOrder,
  documentLanguageSchema,
  HTML_FIELD_MAX,
  type CoverLetterTone,
} from "@/lib/validations/resume";

// Every builder AI action runs the same steps in the same order and stops
// at the first refusal (spec 0007, AC-2): parse the inputs, require a
// session, check the input is not empty, check AI is configured, load the
// resume, charge the account and the address, then make one bounded model
// call. Nothing before the charge costs the caller anything.

// Each tone appends one extra instruction line to the base system prompt
// below rather than replacing it.
const TONE_INSTRUCTIONS: Record<CoverLetterTone, string> = {
  direct: "Tone: direct — get straight to the point, active voice, no throat-clearing.",
  warm: "Tone: warm — personable and enthusiastic while staying professional and specific, not gushing.",
  formal: "Tone: formal — traditional and measured register, no contractions.",
  brief:
    "Tone: brief — as short as the letter can be while still making the case (2 short paragraphs, not 3-4).",
};

export type AiResult<T> = { data?: T; error?: string; signIn?: true };

// The options every builder model call shares (AC-4): one paid call per
// charge, a timeout, and no "thinking" tokens eating the output cap.
function boundedCall() {
  return {
    model: AI_MODEL,
    maxRetries: AI_MAX_RETRIES,
    abortSignal: AbortSignal.timeout(AI_TIMEOUT_MS),
    providerOptions: AI_NO_THINKING,
  };
}

// Text that goes into the document is written in the resume's language;
// feedback shown in the UI, in the reader's (spec 0013, AC-8).
function systemPrompt(task: string, language: Locale) {
  return `${task}\n${languageInstruction(language)}\n${UNTRUSTED_DATA_RULE}`;
}

// A signed out caller learns to sign in, and spends nothing (AC-1).
function refuseSignedOut(feature: AiFeature, t: AiMessage): AiResult<never> {
  logSecurityEvent({ event: "ai_refused", reason: "sign_in", feature });
  return { error: t("signIn"), signIn: true };
}

// A failed, timed out or refused model answer keeps both charges: the
// provider was used (AC-3). Only the error's name and status are logged.
function failed(feature: AiFeature, error: unknown, t: AiMessage): AiResult<never> {
  const classified = classifyAiError(error);
  logSecurityEvent({ event: "ai_failed", feature, ...classified });
  return { error: t(classified.reason === "timeout" ? "timeout" : "failed") };
}

// Output the action itself refuses after a successful call (AC-5, AC-6).
function badOutput(
  feature: AiFeature,
  error: "EmptyOutput" | "OutputTooLong",
  t: AiMessage,
): AiResult<never> {
  logSecurityEvent({ event: "ai_failed", reason: "error", feature, error });
  return { error: t("failed") };
}

// resumeId threaded through so these features operate on the resume open
// in the builder, not silently on the user's most-recent one once they
// have more than one. The summary holds no contact details (AC-9).
async function loadResumeData(resumeId?: string) {
  const resume = await getActiveResume(resumeId);
  if (!resume) {
    return null;
  }
  return {
    documentLanguage: resume.documentLanguage as Locale,
    summary: summarizeResumeForPrompt({
      personalDetails: resume.personalDetails,
      employment: resume.employment,
      education: resume.education,
      skills: resume.skills,
      customSections: resume.customSections,
      sectionOrder: resume.sectionOrder ?? defaultSectionOrder,
    }),
  };
}

function resumeBlock(data: NonNullable<Awaited<ReturnType<typeof loadResumeData>>>) {
  return wrapUntrusted("resume", JSON.stringify(data.summary));
}

// `documentLanguage` is the builder's current resume language, since the
// bullet goes into the document; anything else falls back to the UI locale.
export async function rewriteBulletAction(
  text: string,
  documentLanguage?: Locale,
): Promise<AiResult<string>> {
  const t = await getAiMessages();
  // Parsed first, not just trimmed: `text` is typed `string` for the UI's
  // benefit, but a Server Action is a public endpoint that can be handed
  // anything, of any length.
  const parsed = aiBulletSchema.safeParse(text);
  if (!parsed.success) {
    return { error: t("bulletTooLong") };
  }
  const user = await requireUser();
  if (!user) {
    return refuseSignedOut("rewrite", t);
  }
  if (!parsed.data.trim()) {
    return { error: t("nothingToRewrite") };
  }
  if (!(await isAiConfigured())) {
    return { error: t("notConfigured") };
  }
  if (!(await chargeAi("rewrite", user.id)).ok) {
    return { error: t("tooManyRequests") };
  }

  let rewritten: string;
  try {
    const result = await generateText({
      ...boundedCall(),
      maxOutputTokens: AI_MAX_OUTPUT_TOKENS.rewrite,
      system: systemPrompt(
        "You rewrite weak resume bullet points into strong, quantified, action-verb-led bullets. Return only the rewritten bullet as one line of plain text — no preamble, no quotes, no markdown, no HTML.",
        documentLanguageSchema.safeParse(documentLanguage).data ?? (await getUiLocale()),
      ),
      prompt: wrapUntrusted("bullet", parsed.data),
    });
    rewritten = result.text;
  } catch (error) {
    return failed("rewrite", error, t);
  }

  // One line of plain text, whatever came back (AC-6): markup and an echoed
  // <bullet> tag are stripped, newlines collapsed, the length capped.
  const line = htmlToPlainText(rewritten).trim().slice(0, AI_BULLET_OUTPUT_MAX_CHARS).trim();
  if (!line) {
    return badOutput("rewrite", "EmptyOutput", t);
  }
  return { data: line };
}

export async function critiqueResumeAction(resumeId?: string): Promise<AiResult<ResumeCritique>> {
  const t = await getAiMessages();
  const parsedId = optionalResumeIdSchema.safeParse(resumeId);
  if (!parsedId.success) {
    return { error: t("noResumeCritique") };
  }
  const user = await requireUser();
  if (!user) {
    return refuseSignedOut("critique", t);
  }
  if (!(await isAiConfigured())) {
    return { error: t("notConfigured") };
  }
  const data = await loadResumeData(parsedId.data);
  if (!data) {
    return { error: t("noResumeCritique") };
  }
  if (!(await chargeAi("critique", user.id)).ok) {
    return { error: t("tooManyRequests") };
  }

  try {
    const { object } = await generateObject({
      ...boundedCall(),
      maxOutputTokens: AI_MAX_OUTPUT_TOKENS.critique,
      schema: resumeCritiqueSchema,
      system: systemPrompt(
        "You are a career coach reviewing a resume. Score clarity, impact, and length from 1-10 each with one-sentence feedback, plus up to 5 concrete, specific improvement suggestions.",
        await getUiLocale(),
      ),
      prompt: resumeBlock(data),
    });
    return { data: object };
  } catch (error) {
    return failed("critique", error, t);
  }
}

export async function analyzeJobDescriptionAction(
  jobDescription: string,
  resumeId?: string,
): Promise<AiResult<KeywordGap>> {
  const t = await getAiMessages();
  const parsed = aiJobDescriptionSchema.safeParse(jobDescription);
  if (!parsed.success) {
    return { error: t("jobDescriptionTooLong") };
  }
  const parsedId = optionalResumeIdSchema.safeParse(resumeId);
  if (!parsedId.success) {
    return { error: t("noResumeKeywords") };
  }
  const user = await requireUser();
  if (!user) {
    return refuseSignedOut("keyword_gap", t);
  }
  if (!parsed.data.trim()) {
    return { error: t("pasteJobDescription") };
  }
  if (!(await isAiConfigured())) {
    return { error: t("notConfigured") };
  }
  const data = await loadResumeData(parsedId.data);
  if (!data) {
    return { error: t("noResumeKeywords") };
  }
  if (!(await chargeAi("keyword_gap", user.id)).ok) {
    return { error: t("tooManyRequests") };
  }

  try {
    const { object } = await generateObject({
      ...boundedCall(),
      maxOutputTokens: AI_MAX_OUTPUT_TOKENS.keywordGap,
      schema: keywordGapSchema,
      system: systemPrompt(
        "Compare the job description's key skills/requirements against the resume content. Return matchedKeywords (skills/terms present in both) and missingKeywords (skills/terms the job description emphasizes that the resume doesn't mention). Keep each list to specific, concrete terms — not generic filler words. Copy every keyword exactly as written in the job description or resume, in its original language: never translate a keyword, even when the output language below is different.",
        await getUiLocale(),
      ),
      prompt: `${resumeBlock(data)}\n\n${wrapUntrusted("job_description", parsed.data)}`,
    });
    return { data: object };
  } catch (error) {
    return failed("keyword_gap", error, t);
  }
}

export async function generateCoverLetterAction(
  jobDescription: string,
  resumeId?: string,
  tone?: CoverLetterTone,
): Promise<AiResult<string>> {
  const t = await getAiMessages();
  const parsed = aiJobDescriptionSchema.safeParse(jobDescription);
  if (!parsed.success) {
    return { error: t("jobDescriptionTooLong") };
  }
  const parsedId = optionalResumeIdSchema.safeParse(resumeId);
  if (!parsedId.success) {
    return { error: t("noResumeCoverLetter") };
  }
  // An unrecognised tone falls back to the base prompt rather than
  // failing the request: the tone is a refinement, and the chip that
  // produces it is cosmetic next to the letter itself.
  const validTone = coverLetterToneSchema.safeParse(tone).data;

  const user = await requireUser();
  if (!user) {
    return refuseSignedOut("cover_letter", t);
  }
  if (!parsed.data.trim()) {
    return { error: t("pasteJobDescription") };
  }
  if (!(await isAiConfigured())) {
    return { error: t("notConfigured") };
  }
  const data = await loadResumeData(parsedId.data);
  if (!data) {
    return { error: t("noResumeCoverLetter") };
  }
  if (!(await chargeAi("cover_letter", user.id)).ok) {
    return { error: t("tooManyRequests") };
  }

  const baseSystem =
    "You write concise, specific cover letters (3-4 short paragraphs) grounded only in the candidate's actual resume content — never invent experience they don't have. Return clean HTML using only <p> tags, no markdown, no preamble, no code fences.";

  let text: string;
  try {
    const result = await generateText({
      ...boundedCall(),
      maxOutputTokens: AI_MAX_OUTPUT_TOKENS.coverLetter,
      system: systemPrompt(
        validTone ? `${baseSystem}\n${TONE_INSTRUCTIONS[validTone]}` : baseSystem,
        data.documentLanguage,
      ),
      prompt: `${resumeBlock(data)}\n\n${wrapUntrusted("job_description", parsed.data)}`,
    });
    text = result.text;
  } catch (error) {
    return failed("cover_letter", error, t);
  }

  // The model's HTML is untrusted: a job ad can steer it into writing
  // markup. It is cleaned here and never returned uncleaned (AC-5).
  const clean = sanitizeHtml(text.trim());
  if (!htmlToPlainText(clean)) {
    return badOutput("cover_letter", "EmptyOutput", t);
  }
  if (clean.length > HTML_FIELD_MAX) {
    return badOutput("cover_letter", "OutputTooLong", t);
  }
  return { data: clean };
}
