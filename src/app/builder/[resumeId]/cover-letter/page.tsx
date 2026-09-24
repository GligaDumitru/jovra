import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BuilderRouteSkeleton } from "@/components/builder/builder-route-skeleton";
import { CoverLetterShell } from "@/components/builder/cover-letter-shell";
import { getActiveResume, resolveLinks, resolvePersonalDetails } from "@/lib/resume/service";
import { defaultCoverLetter } from "@/lib/validations/resume";

export const metadata: Metadata = {
  title: "Cover letter",
  robots: { index: false },
};

export default function CoverLetterResumePage({
  params,
}: {
  params: Promise<{ resumeId: string }>;
}) {
  return (
    <Suspense fallback={<BuilderRouteSkeleton />}>
      <CoverLetterData params={params} />
    </Suspense>
  );
}

async function CoverLetterData({ params }: { params: Promise<{ resumeId: string }> }) {
  const { resumeId } = await params;
  const resume = await getActiveResume(resumeId);
  if (!resume) {
    notFound();
  }

  return (
    <CoverLetterShell
      resumeId={resumeId}
      initialCoverLetter={resume.coverLetter ?? defaultCoverLetter}
      personalDetails={resolvePersonalDetails(resume.personalDetails)}
      links={resolveLinks(resume)}
      initialUpdatedAt={resume.updatedAt ? resume.updatedAt.toISOString() : null}
    />
  );
}
