import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { appUrl } from "@/lib/app-url";
import { runExport } from "@/lib/pdf/export-guard";
import { renderCookieHeader } from "@/lib/pdf/render-cookies";
import { renderPdf } from "@/lib/pdf/render-pdf";
import { getExportTarget, markResumeExported } from "@/lib/resume/service";

// Above the 45 second render deadline plus the 5 second close bound, and
// equal to the export lease (spec 0006, AC-5). Allowed on Fluid Compute.
export const maxDuration = 60;

// Streams the PDF directly to the client — no persistent storage, nothing
// touches disk.
//
// Puppeteer navigates to /print/resume (a real Server Component page using
// the same ResumePreview the live preview uses) instead of hand-building
// HTML — Next 16 blocks react-dom/server anywhere reachable from a Route
// Handler, and this is the sanctioned way around it.
//
// runExport puts the same site check, the budget, the lease and the error
// mapping around it (spec 0006).
export async function GET(request: Request) {
  // An explicit resumeId makes this export the exact resume open in the
  // builder, not silently the user's most-recently-touched one.
  const resumeId = new URL(request.url).searchParams.get("resumeId") ?? undefined;

  return runExport(request, "pdf", {
    prepare: async () => {
      const resume = await getExportTarget(resumeId);
      return resume
        ? { ok: true, value: resume }
        : {
            ok: false,
            // No such resume keeps its charge (spec 0006, AC-14).
            refund: false,
            response: NextResponse.json({ error: "No resume to export yet" }, { status: 404 }),
          };
    },
    produce: async (resume) => {
      const cookieHeader = renderCookieHeader((await headers()).get("cookie"));
      const printUrl = new URL(`${appUrl()}/print/resume`);
      if (resumeId) {
        printUrl.searchParams.set("resumeId", resumeId);
      }
      const pdf = await renderPdf({
        url: printUrl.toString(),
        cookieHeader,
        logFormat: "pdf",
        format: resume.layoutSettings?.pageFormat ?? "a4",
        // Mirrors resume-preview.tsx's --margin-tb fallback (48px); a custom
        // marginTopBottom is stored in inches, converted here to px.
        topBottomMarginPx: resume.layoutSettings?.marginTopBottom
          ? resume.layoutSettings.marginTopBottom * 96
          : undefined,
      });
      await markResumeExported(String(resume._id)).catch((error: unknown) => console.error(error));

      const fullName = resume.personalDetails?.fullName || "resume";
      return new Response(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${fullName.replace(/[^a-z0-9]+/gi, "-")}.pdf"`,
        },
      });
    },
  });
}
