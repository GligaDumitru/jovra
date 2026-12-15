import { NextResponse } from "next/server";

import { renderResumeDocx } from "@/lib/docx/render-docx";
import { consumeRateLimitForCaller, rateLimitResponse } from "@/lib/rate-limit";
import { getActiveResume, markResumeExported, resolveLinks } from "@/lib/resume/service";
import { TEMPLATE_METADATA } from "@/lib/resume/template-metadata";
import { defaultSectionOrder, type TemplateId } from "@/lib/validations/resume";

// Gated per-template via TEMPLATE_METADATA.supportsDocxExport — a 404 for
// an unsupported template is intentional, not a bug: a broken
// auto-generated DOCX is worse than honestly not offering one.
export async function GET(request: Request) {
  const limit = await consumeRateLimitForCaller("export");
  if (!limit.allowed) {
    return rateLimitResponse(limit);
  }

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
  await markResumeExported(String(resume._id)).catch((error: unknown) => console.error(error));

  const fullName = resume.personalDetails.fullName || "resume";
  return new Response(new Uint8Array(docx), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${fullName.replace(/[^a-z0-9]+/gi, "-")}.docx"`,
    },
  });
}
