import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { renderPdf } from "@/lib/pdf/render-pdf";
import { consumeRateLimitForCaller, rateLimitResponse } from "@/lib/rate-limit";
import { getActiveResume, markResumeExported } from "@/lib/resume/service";

// Same reasoning as app/api/resumes/export/route.ts — navigates Puppeteer to
// a real Server Component page instead of hand-building HTML.
export async function GET(request: Request) {
  const limit = await consumeRateLimitForCaller("export");
  if (!limit.allowed) {
    return rateLimitResponse(limit);
  }

  const resumeId = new URL(request.url).searchParams.get("resumeId") ?? undefined;
  const resume = await getActiveResume(resumeId);
  if (!resume) {
    return NextResponse.json({ error: "No cover letter to export yet" }, { status: 404 });
  }

  const cookieHeader = (await headers()).get("cookie");
  const printUrl = new URL(`${env.APP_URL}/print/cover-letter`);
  if (resumeId) {
    printUrl.searchParams.set("resumeId", resumeId);
  }
  // Cover letters have no user-configurable margin — match the fixed 56px
  // .cover-letter-sheet padding template-styles.ts already uses.
  const pdf = await renderPdf({ url: printUrl.toString(), cookieHeader, topBottomMarginPx: 56 });
  await markResumeExported(String(resume._id)).catch((error: unknown) => console.error(error));

  const fullName = resume.personalDetails.fullName || "cover-letter";
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fullName.replace(/[^a-z0-9]+/gi, "-")}-cover-letter.pdf"`,
    },
  });
}
