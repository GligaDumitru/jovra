import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CoverLetterPreview } from "@/components/builder/cover-letter-preview";
import { getDocumentText } from "@/lib/resume/document-messages";
import { getActiveResume, resolveLinks, resolvePersonalDetails } from "@/lib/resume/service";

// Only the export's headless browser opens this page; it is never meant to
// be found by a search engine (spec 0006, AC-10).
export const metadata: Metadata = { robots: { index: false } };

// Same reasoning as app/print/resume/page.tsx.
export default function PrintCoverLetterPage({
  searchParams,
}: {
  searchParams: Promise<{ resumeId?: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <PrintCoverLetterData searchParams={searchParams} />
    </Suspense>
  );
}

async function PrintCoverLetterData({
  searchParams,
}: {
  searchParams: Promise<{ resumeId?: string }>;
}) {
  const { resumeId } = await searchParams;
  const resume = await getActiveResume(resumeId);
  if (!resume) {
    notFound();
  }
  // The row's own language, whoever opens the page (spec 0013, AC-7).
  const { language, messages } = await getDocumentText(resume.documentLanguage);

  return (
    <CoverLetterPreview
      documentLanguage={language}
      documentMessages={messages}
      // resolvePersonalDetails backfills fields missing from older
      // documents, same as print/resume/page.tsx.
      personalDetails={resolvePersonalDetails(resume.personalDetails)}
      links={resolveLinks(resume)}
      body={resume.coverLetter?.body ?? ""}
      templateId={resume.coverLetter?.templateId ?? "formal"}
    />
  );
}
