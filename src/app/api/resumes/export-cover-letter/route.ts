import { NextResponse } from "next/server";

import { getActiveResume } from "@/lib/resume/service";
import { getCoverLetterCss, prepareCoverLetterData } from "@/lib/pdf/prepare-data";
import { renderCoverLetterHtml } from "@/lib/pdf/templates";
import { renderPdf } from "@/lib/pdf/render-pdf";

export async function GET() {
  const resume = await getActiveResume();
  if (!resume) {
    return NextResponse.json({ error: "No cover letter to export yet" }, { status: 404 });
  }

  const templateId = resume.coverLetter?.templateId ?? "formal";
  const data = prepareCoverLetterData({
    personalDetails: resume.personalDetails,
    body: resume.coverLetter?.body ?? "",
  });

  const html = renderCoverLetterHtml({ ...data, css: getCoverLetterCss(templateId) });
  const pdf = await renderPdf(html);

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${data.fullName.replace(/[^a-z0-9]+/gi, "-") || "cover-letter"}-cover-letter.pdf"`,
    },
  });
}
