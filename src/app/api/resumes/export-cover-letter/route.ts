import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { env } from "@/lib/env";
import { renderPdf } from "@/lib/pdf/render-pdf";
import { getActiveResume } from "@/lib/resume/service";

// Same reasoning as app/api/resumes/export/route.ts — navigates Puppeteer to
// a real Server Component page instead of hand-building HTML.
export async function GET() {
  const resume = await getActiveResume();
  if (!resume) {
    return NextResponse.json({ error: "No cover letter to export yet" }, { status: 404 });
  }

  const cookieHeader = (await headers()).get("cookie");
  const pdf = await renderPdf({ url: `${env.APP_URL}/print/cover-letter`, cookieHeader });

  const fullName = resume.personalDetails.fullName || "cover-letter";
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fullName.replace(/[^a-z0-9]+/gi, "-")}-cover-letter.pdf"`,
    },
  });
}
