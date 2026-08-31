import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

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
    <Suspense fallback={<CoverLetterSkeleton />}>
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

function CoverLetterSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-8 px-6 py-8 lg:flex-row lg:gap-12">
      <div className="h-96 flex-1 animate-pulse rounded-lg bg-muted/50" />
      <div className="h-96 flex-1 animate-pulse rounded-lg bg-muted/50" />
    </div>
  );
}
