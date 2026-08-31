import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ResumePreview } from "@/components/builder/resume-preview";
import { getActiveResume, resolveLinks, resolvePersonalDetails } from "@/lib/resume/service";
import {
  defaultLayoutSettings,
  defaultSectionOrder,
  defaultTextSettings,
} from "@/lib/validations/resume";

// A real Server Component page, not a hand-rendered HTML string — Next 16
// blocks react-dom/server inside anything reachable from a Route Handler,
// and this is the sanctioned way around it: Puppeteer navigates here
// (render-pdf.ts) instead of consuming a raw string, so PDF export goes
// through the exact same render path as every other page. Same
// session/anon-draft cookie as the builder — Puppeteer forwards the
// exporting request's Cookie header, see export/route.ts. Suspense boundary
// for the same reason as builder/page.tsx: the cookie read can't join the
// static shell under Cache Components.
export default function PrintResumePage({
  searchParams,
}: {
  searchParams: Promise<{ resumeId?: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <PrintResumeData searchParams={searchParams} />
    </Suspense>
  );
}

async function PrintResumeData({ searchParams }: { searchParams: Promise<{ resumeId?: string }> }) {
  const { resumeId } = await searchParams;
  const resume = await getActiveResume(resumeId);
  if (!resume) {
    notFound();
  }

  return (
    <ResumePreview
      // Real, pre-existing gap found while adding showPhoto (§5.4/§8.8's
      // read-time migration, see resolvePersonalDetails' own comment) —
      // this route read the raw stored document directly, unlike
      // builder/page.tsx, so any resume predating a personalDetails field
      // (locale/dateOfBirth/showDateOfBirth/showMaritalStatus/nationality/
      // now showPhoto) would silently render differently in an exported
      // PDF than in the live preview that produced it — exactly the
      // preview/export drift this app's whole architecture exists to
      // prevent (PRD §13.2).
      personalDetails={resolvePersonalDetails(resume.personalDetails)}
      links={resolveLinks(resume)}
      employment={resume.employment}
      education={resume.education}
      skills={resume.skills}
      skillsShowLevel={resume.skillsShowLevel ?? true}
      languages={resume.languages ?? []}
      languagesShowLevel={resume.languagesShowLevel ?? true}
      customSections={resume.customSections}
      sectionOrder={resume.sectionOrder ?? defaultSectionOrder}
      templateId={resume.templateId ?? "minimal"}
      accentColor={resume.accentColor ?? null}
      textSettings={resume.textSettings ?? defaultTextSettings}
      layoutSettings={resume.layoutSettings ?? defaultLayoutSettings}
    />
  );
}
