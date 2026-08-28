import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CoverLetterPreview } from "@/components/builder/cover-letter-preview";
import { getActiveResume, resolveLinks } from "@/lib/resume/service";

// Same reasoning as app/print/resume/page.tsx.
export default function PrintCoverLetterPage() {
  return (
    <Suspense fallback={null}>
      <PrintCoverLetterData />
    </Suspense>
  );
}

async function PrintCoverLetterData() {
  const resume = await getActiveResume();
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
