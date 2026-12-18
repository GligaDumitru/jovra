import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { appUrl } from "@/lib/app-url";
import { runExport } from "@/lib/pdf/export-guard";
import { renderCookieHeader } from "@/lib/pdf/render-cookies";
import { renderPdf } from "@/lib/pdf/render-pdf";
import { getExportTarget, markResumeExported } from "@/lib/resume/service";

// Same as app/api/resumes/export/route.ts (spec 0006, AC-5).
export const maxDuration = 60;

// Same reasoning as app/api/resumes/export/route.ts — navigates Puppeteer to
// a real Server Component page instead of hand-building HTML. Shares the
// resume export's budget and lease.
export async function GET(request: Request) {
  const resumeId = new URL(request.url).searchParams.get("resumeId") ?? undefined;

  return runExport(request, "cover_letter_pdf", {
    prepare: async () => {
      const resume = await getExportTarget(resumeId);
      return resume
        ? { ok: true, value: resume }
        : {
            ok: false,
            // No such resume keeps its charge (spec 0006, AC-14).
            refund: false,
            response: NextResponse.json(
              { error: "No cover letter to export yet" },
              { status: 404 },
            ),
          };
    },
    produce: async (resume) => {
      const cookieHeader = renderCookieHeader((await headers()).get("cookie"));
      const printUrl = new URL(`${appUrl()}/print/cover-letter`);
      if (resumeId) {
        printUrl.searchParams.set("resumeId", resumeId);
      }
      // Cover letters have no user-configurable margin — match the fixed 56px
      // .cover-letter-sheet padding template-styles.ts already uses.
      const pdf = await renderPdf({
        url: printUrl.toString(),
        cookieHeader,
        logFormat: "cover_letter_pdf",
        topBottomMarginPx: 56,
      });
      await markResumeExported(String(resume._id)).catch((error: unknown) => console.error(error));

      const fullName = resume.personalDetails?.fullName || "cover-letter";
      return new Response(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${fullName.replace(/[^a-z0-9]+/gi, "-")}-cover-letter.pdf"`,
        },
      });
    },
  });
}
