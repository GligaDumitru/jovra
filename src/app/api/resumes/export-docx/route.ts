import { getTranslations } from "next-intl/server";
import { NextResponse } from "next/server";

import { renderResumeDocx } from "@/lib/docx/render-docx";
import { runExport } from "@/lib/pdf/export-guard";
import { getDocumentText } from "@/lib/resume/document-messages";
import { getActiveResume, markResumeExported, resolveLinks } from "@/lib/resume/service";
import { TEMPLATE_METADATA } from "@/lib/resume/template-metadata";
import { defaultSectionOrder, type TemplateId } from "@/lib/validations/resume";

// Gated per-template via TEMPLATE_METADATA.supportsDocxExport — a 404 for
// an unsupported template is intentional, not a bug: a broken
// auto-generated DOCX is worse than honestly not offering one.
//
// runExport adds the same site check and its own budget; DOCX starts no
// browser, so it takes no lease (spec 0006).
export async function GET(request: Request) {
  const resumeId = new URL(request.url).searchParams.get("resumeId") ?? undefined;

  return runExport(request, "docx", {
    prepare: async () => {
      const resume = await getActiveResume(resumeId);
      if (!resume) {
        // No such resume keeps its charge (spec 0006, AC-14).
        return {
          ok: false,
          refund: false,
          response: NextResponse.json(
            { error: (await getTranslations("Errors"))("docxNoResume") },
            { status: 404 },
          ),
        };
      }
      const templateId: TemplateId = resume.templateId ?? "minimal";
      if (!TEMPLATE_METADATA[templateId].supportsDocxExport) {
        // Not the caller's fault: the unit goes back (spec 0006, AC-3).
        return {
          ok: false,
          refund: true,
          response: NextResponse.json(
            { error: (await getTranslations("Errors"))("docxUnsupported") },
            { status: 404 },
          ),
        };
      }
      return { ok: true, value: resume };
    },
    produce: async (resume) => {
      const docx = await renderResumeDocx({
        personalDetails: resume.personalDetails,
        links: resolveLinks(resume),
        employment: resume.employment,
        education: resume.education,
        skills: resume.skills,
        languages: resume.languages ?? [],
        customSections: resume.customSections,
        sectionOrder: resume.sectionOrder ?? defaultSectionOrder,
        dateFormat: resume.layoutSettings?.dateFormat ?? "iso",
        // The row's language, not the reader's (spec 0013, AC-7).
        document: await getDocumentText(resume.documentLanguage),
      });
      await markResumeExported(String(resume._id)).catch((error: unknown) => console.error(error));

      const fullName = resume.personalDetails.fullName || "resume";
      return new Response(new Uint8Array(docx), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="${fullName.replace(/[^a-z0-9]+/gi, "-")}.docx"`,
        },
      });
    },
  });
}
