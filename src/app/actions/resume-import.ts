"use server";

import { generateObject } from "ai";
import mammoth from "mammoth";
import { AuthError } from "next-auth";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { signIn } from "@/auth";
import { AI_MODEL, isAiConfigured } from "@/lib/ai/client";
import { requireUser } from "@/lib/auth/dal";
import { claimEmail } from "@/lib/auth/service";
import {
  consumeEmailRateLimit,
  consumeRateLimitForCaller,
  consumeRateLimitForIp,
  refundEmailRateLimit,
} from "@/lib/rate-limit";
import { createResumeFromImport } from "@/lib/resume/service";
import { importedResumeSchema } from "@/lib/validations/ai";

// Separate from actions/ai.ts (operates on an *existing* resume) and
// actions/photo.ts (no AI call, no Blob storage — the file itself is
// never persisted, only what the model extracts from it). Shared by both
// import entry points below (dashboard and the anonymous homepage
// upload) — a single constant so the two can't silently drift apart the
// way they previously had (15MB PDF-only vs. 10MB PDF+DOCX).
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// A server action's argument is whatever the caller sent, so the FormData
// itself is checked before anything calls .get() on it.
const formDataSchema = z.instanceof(FormData);

const DOCX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const LEGACY_DOC_MEDIA_TYPE = "application/msword";

const SYSTEM_PROMPT = `You extract structured résumé data from an uploaded document, which may be exported from any résumé builder, job site, or word processor — the visual design, column layout, and section order vary completely and must not affect what you extract.

Rules:
- Extract only what is actually present in the document. Never invent, guess, or embellish employment history, dates, schools, or skills that aren't there.
- Normalize every date to "YYYY-MM" when both month and year are known, or "YYYY" when only the year is known. Leave a date blank ("") if it truly can't be determined.
- If a role or program is ongoing ("Present", "Current", "Now", or no end date given for the most recent entry), set current to true and leave endDate blank.
- Classify each link by its domain/context: linkedin.com links are "linkedin"; a personal site or portfolio is "portfolio"; anything else (GitHub, Twitter/X, other) is "other".
- Skills and languages are separate lists — do not put programming languages or tools under languages, and do not put spoken/written languages under skills.
- Anything real that doesn't fit employment, education, skills, or languages — certifications, projects, awards, publications, volunteer work — goes into customSections, grouped one section per category actually present (e.g. one "Certifications" section with one item per certification). Never invent a category that has no real content behind it.
- If the document has no extractable résumé content at all, return the schema with every field empty rather than guessing.

Every "description" field is rendered as rich text, not plain text — preserve the source document's own formatting instead of flattening it:
- If the source uses a bulleted or numbered list for a role/entry's responsibilities (the overwhelmingly common case), emit real HTML: "<ul><li>First point</li><li>Second point</li></ul>" (or "<ol>" if the source is actually numbered, not bulleted). Never join list items into one paragraph, and never emit a literal "•", "-", or "1." character as plain text — use real "<li>" elements. Keep each bullet as its own separate "<li>" — don't merge multiple bullets into one, and don't split one bullet across several.
- If any text within a bullet or paragraph is visually bold, italic, or underlined in the source (a very common pattern: a bolded lead-in phrase like "Frontend Development:" followed by plain-text detail, or a bolded key term mid-sentence), wrap exactly that emphasized span — not the whole line — in real "<strong>"/"<em>"/"<u>" markup. Don't flatten emphasis to plain text, and don't add emphasis that isn't actually there in the source.
- If the source is flowing prose with no list, use "<p>...</p>" (one per paragraph) — preserve the source's own paragraph breaks; don't collapse separate paragraphs into one, and don't split one paragraph into several.
- The only tags allowed anywhere in a description are: p, ul, ol, li, strong, em, u, a (with an href attribute). No other tags, no markdown, no attributes besides href.
- An empty description is "" (no tags).`;

// PDF goes to the model as a real file attachment; .docx has no equivalent
// Gateway support, so mammoth extracts its raw text first instead.
async function extractResumeFromPdf(buffer: Buffer, filename: string) {
  const { object } = await generateObject({
    model: AI_MODEL,
    schema: importedResumeSchema,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "Extract this résumé's data per the schema." },
          { type: "file", data: buffer, mediaType: "application/pdf", filename },
        ],
      },
    ],
    system: SYSTEM_PROMPT,
  });
  return object;
}

async function extractResumeFromDocx(buffer: Buffer) {
  const { value: text } = await mammoth.extractRawText({ buffer });
  const { object } = await generateObject({
    model: AI_MODEL,
    schema: importedResumeSchema,
    messages: [{ role: "user", content: `Extract this résumé's data per the schema.\n\n${text}` }],
    system: SYSTEM_PROMPT,
  });
  return object;
}

// Dashboard's own import — already signed-in, so (unlike uploadCvAction
// below) there's no email to claim first. Supports the same PDF/DOCX pair
// uploadCvAction does; the two used to diverge (this one was PDF-only)
// for no real reason tied to being a signed-in surface.
export async function importResumeAction(
  formData: FormData,
): Promise<{ id: string } | { error: string }> {
  if (!formDataSchema.safeParse(formData).success) {
    return { error: "No file received." };
  }

  // Authorization next, before the file is read and long before the
  // model is called. createResumeFromImport does require a session, but
  // it only runs *after* extraction, so an unauthenticated caller used to
  // be able to loop this action and spend AI budget for the cost of an
  // HTTP request — the sign-in error came back after the bill.
  const user = await requireUser();
  if (!user) {
    return { error: "Sign in to import a resume." };
  }

  // Structural validation before the (much more expensive) AI check — a
  // malformed upload should say so, not report an unrelated config problem.
  const file = formData.get("resume");
  if (!(file instanceof File)) {
    return { error: "No file received." };
  }
  if (file.type === LEGACY_DOC_MEDIA_TYPE) {
    return {
      error: "Legacy .doc files aren't supported yet — save as .docx or PDF and try again.",
    };
  }
  const isPdf = file.type === "application/pdf";
  const isDocx = file.type === DOCX_MEDIA_TYPE;
  if (!isPdf && !isDocx) {
    return { error: "That file isn't a PDF or DOCX. Try a different file." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { error: "That file is too large — try one under 10MB." };
  }

  if (!(await isAiConfigured())) {
    return {
      error:
        "AI features aren't configured yet (missing AI_GATEWAY_API_KEY) — can't read your resume.",
    };
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const object = isPdf
      ? await extractResumeFromPdf(buffer, file.name)
      : await extractResumeFromDocx(buffer);
    const id = await createResumeFromImport(object);
    revalidatePath("/dashboard");
    return { id };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't read that file. Try again in a moment, or a different file." };
  }
}

const uploadCvEmailSchema = z.email();

// Homepage "Upload my CV" — same extraction pipeline as
// importResumeAction, but reached with no session yet, so it claims
// the email first (a new one signs in and continues; an existing one gets
// the collision message + a real magic link, never touching the file).
// signIn uses `redirect: false` so this action can keep running afterward
// and create the resume. The new session can't be read until the next
// request, so the resume's owner is passed along explicitly.
export async function uploadCvAction(
  formData: FormData,
): Promise<{ id: string } | { error: string }> {
  // The public homepage path: no session to key on, an account created on
  // success, and an AI call either way. Metered on upload rather than
  // signup so a visitor retrying a bad file does not burn their one
  // account-creation allowance.
  //
  // Charged against the address as well as the caller, because this
  // action *creates the account* it would otherwise be keyed on: claim a
  // new email, get a new session, get a fresh per-user budget. Email
  // ownership is never proven, so that loop is free. The address is the
  // one identifier the caller cannot mint.
  if (!formDataSchema.safeParse(formData).success) {
    return { error: "No file received." };
  }
  const limit = await consumeRateLimitForCaller("upload");
  const perAddress = await consumeRateLimitForIp("upload");
  if (!limit.allowed || !perAddress.allowed) {
    return { error: "Too many uploads for now. Try again in a little while." };
  }

  const file = formData.get("resume");
  const emailRaw = formData.get("email");

  if (!(file instanceof File)) {
    return { error: "No file received." };
  }
  const parsedEmail = uploadCvEmailSchema.safeParse(emailRaw);
  if (!parsedEmail.success) {
    return { error: "Enter a valid email." };
  }
  const email = parsedEmail.data;

  if (file.type === LEGACY_DOC_MEDIA_TYPE) {
    return {
      error: "Legacy .doc files aren't supported yet — save as .docx or PDF and try again.",
    };
  }
  const isPdf = file.type === "application/pdf";
  const isDocx = file.type === DOCX_MEDIA_TYPE;
  if (!isPdf && !isDocx) {
    return { error: "That file isn't a PDF or DOCX. Try a different file." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { error: "That file is too large — try one under 10MB." };
  }
  if (!(await isAiConfigured())) {
    return {
      error:
        "AI features aren't configured yet (missing AI_GATEWAY_API_KEY) — can't read your resume.",
    };
  }

  // Same reservation shape as claimEmailAction: the collision branch
  // mails the submitted address, so it is metered like any other send.
  const emailBudget = await consumeEmailRateLimit(email);
  if (!emailBudget.allowed) {
    return { error: "Too many requests. Try again in a little while." };
  }

  let claimResult: Awaited<ReturnType<typeof claimEmail>>;
  try {
    claimResult = await claimEmail(email, email.split("@")[0]);
  } catch (error) {
    await refundEmailRateLimit(email);
    throw error;
  }

  if (claimResult.claimed || !claimResult.sent) {
    await refundEmailRateLimit(email);
  }

  if (!claimResult.claimed) {
    return {
      error:
        "A user with the email address provided already exists! Go check your email! It has a magic link to sign you in.",
    };
  }

  try {
    await signIn("onboarding-claim", { token: claimResult.claimToken, redirect: false });
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "Something went wrong signing you in. Try again." };
    }
    throw error;
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const object = isPdf
      ? await extractResumeFromPdf(buffer, file.name)
      : await extractResumeFromDocx(buffer);
    const id = await createResumeFromImport(object, claimResult.user._id.toString());
    revalidatePath("/dashboard");
    return { id };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't read that file. Try again in a moment, or a different file." };
  }
}
