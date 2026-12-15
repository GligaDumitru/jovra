import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { renderPdf } from "@/lib/pdf/render-pdf";
import { consumeRateLimitForCaller, rateLimitResponse } from "@/lib/rate-limit";
import { getActiveResume, markResumeExported } from "@/lib/resume/service";

// Streams the PDF directly to the client — no persistent storage, nothing
// touches disk.
//
// Puppeteer navigates to /print/resume (a real Server Component page using
// the same ResumePreview the live preview uses) instead of hand-building
// HTML — Next 16 blocks react-dom/server anywhere reachable from a Route
// Handler, and this is the sanctioned way around it.
export async function GET(request: Request) {
  // Every export launches Chromium, and anonymous visitors reach this
  // through the anon-draft cookie.
  const limit = await consumeRateLimitForCaller("export");
  if (!limit.allowed) {
    return rateLimitResponse(limit);
  }

  // An explicit resumeId makes this export the exact resume open in the
  // builder, not silently the user's most-recently-touched one.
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
    // Mirrors resume-preview.tsx's --margin-tb fallback (48px); a custom
    // marginTopBottom is stored in inches, converted here to px.
    topBottomMarginPx: resume.layoutSettings?.marginTopBottom
      ? resume.layoutSettings.marginTopBottom * 96
      : undefined,
  });
  await markResumeExported(String(resume._id)).catch((error: unknown) => console.error(error));

  const fullName = resume.personalDetails.fullName || "resume";
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fullName.replace(/[^a-z0-9]+/gi, "-")}.pdf"`,
    },
  });
}
