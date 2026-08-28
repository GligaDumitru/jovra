import type { Metadata } from "next";
import { Suspense } from "react";

import { CoverLetterShell } from "@/components/builder/cover-letter-shell";
import { getActiveResume, resolveLinks } from "@/lib/resume/service";
import { defaultCoverLetter, defaultPersonalDetails } from "@/lib/validations/resume";

export const metadata: Metadata = {
  title: "Cover letter",
  robots: { index: false },
};

export default function CoverLetterPage() {
  return (
    <Suspense fallback={<CoverLetterSkeleton />}>
      <CoverLetterData />
    </Suspense>
  );
}

async function CoverLetterData() {
  const resume = await getActiveResume();

  return (
    <CoverLetterShell
      initialCoverLetter={resume?.coverLetter ?? defaultCoverLetter}
      personalDetails={resume?.personalDetails ?? defaultPersonalDetails}
      links={resume ? resolveLinks(resume) : []}
    />
  );
}

function CoverLetterSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-8 px-6 py-8 lg:flex-row lg:gap-12">
      <div className="h-96 flex-1 animate-pulse rounded-lg bg-muted/50" />
      <div className="h-96 flex-1 animate-pulse rounded-lg bg-muted/50" />
    </div>
  );
}
