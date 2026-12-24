import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ResumePreview } from "@/components/builder/resume-preview";
import { getDocumentText } from "@/lib/resume/document-messages";
import { getActiveResume, resolveLinks, resolvePersonalDetails } from "@/lib/resume/service";
import {
  defaultLayoutSettings,
  defaultSectionOrder,
  defaultTextSettings,
} from "@/lib/validations/resume";

// Only the export's headless browser opens this page; it is never meant to
// be found by a search engine (spec 0006, AC-10).
export const metadata: Metadata = { robots: { index: false } };

// Puppeteer navigates here (render-pdf.ts) so PDF export renders through
// the same page as the live preview; Suspense wraps the cookie read for
// Cache Components, same as builder/page.tsx.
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
  // The row's own language, whoever opens the page (spec 0013, AC-7).
  const { language, messages } = await getDocumentText(resume.documentLanguage);

  return (
    <ResumePreview
      documentLanguage={language}
      documentMessages={messages}
      // resolvePersonalDetails backfills fields missing from older
      // documents — without it, an old resume would export differently
      // than its own live preview.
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
