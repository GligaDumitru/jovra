import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { renderPdf } from "@/lib/pdf/render-pdf";
import { getActiveResume, markResumeExported } from "@/lib/resume/service";

// Streams the PDF directly to the client — no persistent storage, so nothing
// ever touches disk (the old repo's mistake of committing generated PDFs to
// git isn't just avoided, it's structurally impossible here). Persistent
// storage (Cloudflare R2) is Epic 6's concern, for shareable links — this
// route only needs to exist for as long as the request does.
//
// Puppeteer navigates to /print/resume (a real Server Component page using
// the same ResumePreview the live browser preview uses) instead of consuming
// a hand-built HTML string — Next 16 blocks react-dom/server anywhere
// reachable from a Route Handler, and this is the sanctioned way around it.
// See src/app/print/resume/page.tsx for the render, and render-pdf.ts for
// the navigation + cookie forwarding.
export async function GET(request: Request) {
  // Epic 7 — an explicit resumeId (from BuilderShell's own Export PDF
  // link once one exists) makes this export the exact resume open in the
  // builder, not silently the signed-in user's most-recently-touched one
  // (getActiveResume()'s own fallback for no id) once someone has more
  // than one resume.
  const resumeId = new URL(request.url).searchParams.get("resumeId") ?? undefined;
  const resume = await getActiveResume(resumeId);
  if (!resume) {
    return NextResponse.json({ error: "No resume to export yet" }, { status: 404 });
  }

  const cookieHeader = (await headers()).get("cookie");
  const printUrl = new URL(`${env.APP_URL}/print/resume`);
  if (resumeId) {
    printUrl.searchParams.set("resumeId", resumeId);
  }
  const pdf = await renderPdf({
    url: printUrl.toString(),
    cookieHeader,
    format: resume.layoutSettings?.pageFormat ?? "a4",
  });
  await markResumeExported(resumeId).catch((error: unknown) => console.error(error));

  const fullName = resume.personalDetails.fullName || "resume";
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fullName.replace(/[^a-z0-9]+/gi, "-")}.pdf"`,
    },
  });
}
