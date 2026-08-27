import { NextResponse } from "next/server";

import { getActiveResume } from "@/lib/resume/service";
import { getTemplateCss, prepareTemplateData } from "@/lib/pdf/prepare-data";
import { renderPdf } from "@/lib/pdf/render-pdf";
import { renderResumeHtml } from "@/lib/pdf/templates";
import { defaultSectionOrder } from "@/lib/validations/resume";

// Streams the PDF directly to the client — no persistent storage, so nothing
// ever touches disk (the old repo's mistake of committing generated PDFs to
// git isn't just avoided, it's structurally impossible here). Persistent
// storage (Cloudflare R2) is Epic 6's concern, for shareable links — this
// route only needs to exist for as long as the request does.
export async function GET() {
  const resume = await getActiveResume();
  if (!resume) {
    return NextResponse.json({ error: "No resume to export yet" }, { status: 404 });
  }

  const templateId = resume.templateId ?? "minimal";
  const data = prepareTemplateData({
    personalDetails: resume.personalDetails,
    employment: resume.employment,
    education: resume.education,
    skills: resume.skills,
    customSections: resume.customSections,
    sectionOrder: resume.sectionOrder ?? defaultSectionOrder,
  });

  const html = renderResumeHtml({ ...data, css: getTemplateCss(templateId) });
  const pdf = await renderPdf(html);

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${data.fullName.replace(/[^a-z0-9]+/gi, "-") || "resume"}.pdf"`,
    },
  });
}
