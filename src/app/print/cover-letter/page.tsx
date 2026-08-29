import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CoverLetterPreview } from "@/components/builder/cover-letter-preview";
import { getActiveResume, resolveLinks } from "@/lib/resume/service";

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

  return (
    <CoverLetterPreview
      personalDetails={resume.personalDetails}
      links={resolveLinks(resume)}
      body={resume.coverLetter?.body ?? ""}
      templateId={resume.coverLetter?.templateId ?? "formal"}
    />
  );
}
