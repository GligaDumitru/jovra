import { NextResponse } from "next/server";

import { renderResumeDocx } from "@/lib/docx/render-docx";
import { getActiveResume, markResumeExported, resolveLinks } from "@/lib/resume/service";
import { TEMPLATE_METADATA } from "@/lib/resume/template-metadata";
import { defaultSectionOrder, type TemplateId } from "@/lib/validations/resume";

// Epic 11 — DOCX export, gated per-template (see render-docx.ts's own
// comment for why this can't reuse the shared PDF/preview render path).
// Scoped to whichever templates TEMPLATE_METADATA actually marks
// supportsDocxExport: true for (minimal, at first) — a 404 here for any
// other template is a real, intentional "not offered" response, not a bug,
// matching the PRD's own "a broken auto-generated DOCX is worse than
// honestly not offering one" stance.
export async function GET(request: Request) {
  const resumeId = new URL(request.url).searchParams.get("resumeId") ?? undefined;
  const resume = await getActiveResume(resumeId);
  if (!resume) {
    return NextResponse.json({ error: "No resume to export yet" }, { status: 404 });
  }

  const templateId: TemplateId = resume.templateId ?? "minimal";
  if (!TEMPLATE_METADATA[templateId].supportsDocxExport) {
    return NextResponse.json(
      { error: "DOCX export isn't available for this template yet." },
      { status: 404 },
    );
  }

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
  });
  await markResumeExported(resumeId).catch((error: unknown) => console.error(error));

  const fullName = resume.personalDetails.fullName || "resume";
  return new Response(new Uint8Array(docx), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${fullName.replace(/[^a-z0-9]+/gi, "-")}.docx"`,
    },
  });
}
