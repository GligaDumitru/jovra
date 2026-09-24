import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { BuilderRouteSkeleton } from "@/components/builder/builder-route-skeleton";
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
    <Suspense fallback={<BuilderRouteSkeleton />}>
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
