import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { CoverLetterShell } from "@/components/builder/cover-letter-shell";
import {
  getActiveResume,
  resolveDefaultResumeId,
  resolveLinks,
  resolvePersonalDetails,
} from "@/lib/resume/service";
import { defaultCoverLetter } from "@/lib/validations/resume";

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
  // Epic 7 — same redirect-to-explicit-id reasoning as /builder/page.tsx.
  const defaultResumeId = await resolveDefaultResumeId();
  if (defaultResumeId) {
    redirect(`/builder/${defaultResumeId}/cover-letter`);
  }

  const resume = await getActiveResume();

  return (
    <CoverLetterShell
      initialCoverLetter={resume?.coverLetter ?? defaultCoverLetter}
      personalDetails={resolvePersonalDetails(resume?.personalDetails)}
      links={resume ? resolveLinks(resume) : []}
      initialUpdatedAt={resume?.updatedAt ? resume.updatedAt.toISOString() : null}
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
