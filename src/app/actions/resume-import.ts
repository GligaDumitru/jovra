"use server";

import { generateObject } from "ai";
import { revalidatePath } from "next/cache";

import { AI_MODEL, isAiConfigured } from "@/lib/ai/client";
import { createResumeFromImport } from "@/lib/resume/service";
import { importedResumeSchema } from "@/lib/validations/ai";

// Resume import (docs/REBUILD_BACKLOG.md Epic 7 Tier 2) — kept separate
// from actions/ai.ts (every action there operates on an *existing*
// resume's own data) and from actions/photo.ts (file-upload concerns, but
// no AI call and no Blob storage — the PDF itself is never persisted,
// only what the model extracts from it).
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

const SYSTEM_PROMPT = `You extract structured résumé data from an uploaded PDF, which may be exported from any résumé builder, job site, or word processor — the visual design, column layout, and section order vary completely and must not affect what you extract.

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

export async function importResumeFromPdfAction(
  formData: FormData,
): Promise<{ id: string } | { error: string }> {
  // Structural input validation before the (much more expensive, and
  // separately-configured) AI check — a malformed upload is wrong
  // regardless of whether AI features happen to be configured, and should
  // say so, not report an unrelated configuration problem.
  const file = formData.get("resume");
  if (!(file instanceof File)) {
    return { error: "No PDF file received." };
  }
  if (file.type !== "application/pdf") {
    return { error: "That file isn't a PDF. Export your resume as a PDF and try again." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { error: "That PDF is too large — try one under 15MB." };
  }

  if (!isAiConfigured()) {
    return {
      error: "AI features aren't configured yet (missing AI_GATEWAY_API_KEY) — can't import a PDF.",
    };
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());

    const { object } = await generateObject({
      model: AI_MODEL,
      schema: importedResumeSchema,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Extract this résumé's data per the schema." },
            { type: "file", data: buffer, mediaType: "application/pdf", filename: file.name },
          ],
        },
      ],
      system: SYSTEM_PROMPT,
    });

    const id = await createResumeFromImport(object);
    revalidatePath("/dashboard");
    return { id };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't read that PDF. Try again in a moment, or a different file." };
  }
}
