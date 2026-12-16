import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { BuilderRouteSkeleton } from "@/components/builder/builder-route-skeleton";
import { CoverLetterShell } from "@/components/builder/cover-letter-shell";
import { getExportMessages } from "@/lib/i18n/export-messages";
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
  // Same redirect-to-explicit-id reasoning as /builder/page.tsx.
  const defaultResumeId = await resolveDefaultResumeId();
  if (defaultResumeId) {
    redirect(`/builder/${defaultResumeId}/cover-letter`);
  }

  const [resume, exportMessages] = await Promise.all([getActiveResume(), getExportMessages()]);

  return (
    <CoverLetterShell
      initialCoverLetter={resume?.coverLetter ?? defaultCoverLetter}
      personalDetails={resolvePersonalDetails(resume?.personalDetails)}
      links={resume ? resolveLinks(resume) : []}
      exportMessages={exportMessages}
      initialUpdatedAt={resume?.updatedAt ? resume.updatedAt.toISOString() : null}
    />
  );
}
