import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import { AI_BULLET_MAX_CHARS, AI_JOB_DESCRIPTION_MAX_CHARS } from "@/lib/validations/ai";

// Every message the four builder AI actions return, in the caller's
// language (the `locale` cookie, through next-intl's request config).
// Spec 0007, AC-12.
export type AiMessageKey =
  | "signIn"
  | "tooManyRequests"
  | "notConfigured"
  | "failed"
  | "timeout"
  | "bulletTooLong"
  | "jobDescriptionTooLong"
  | "nothingToRewrite"
  | "pasteJobDescription"
  | "noResumeCritique"
  | "noResumeKeywords"
  | "noResumeCoverLetter";

export type AiMessage = (key: AiMessageKey) => string;

// The limit each `{max}` message names. Other keys ignore `{max}`.
const MAX_FOR: Partial<Record<AiMessageKey, number>> = {
  bulletTooLong: AI_BULLET_MAX_CHARS,
  jobDescriptionTooLong: AI_JOB_DESCRIPTION_MAX_CHARS,
};

// Resolved once per action call.
export async function getAiMessages(): Promise<AiMessage> {
  const [t, locale] = await Promise.all([getTranslations("Ai"), getLocale()]);
  const format = new Intl.NumberFormat(locale);
  return (key) => {
    const max = MAX_FOR[key];
    return t(key, { max: max === undefined ? "" : format.format(max) });
  };
}
