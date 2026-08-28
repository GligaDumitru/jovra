import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { ResumePreview } from "@/components/builder/resume-preview";
import { getSharedResume } from "@/lib/resume/service";
import { defaultSectionOrder } from "@/lib/validations/resume";

// Shared between generateMetadata and the page component below — React's
// cache() dedupes it to a single DB read per request instead of two.
const loadSharedResume = cache((shareId: string) => getSharedResume(shareId));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ shareId: string }>;
}): Promise<Metadata> {
  const { shareId } = await params;
  const resume = await loadSharedResume(shareId);

  if (!resume) {
    return { title: "Resume not found" };
  }

  const name = resume.personalDetails.fullName || "Resume";

  return {
    title: name,
    description: resume.personalDetails.headline || `View ${name}'s resume on Jovra.`,
    // Shared-link resumes are unlisted, not meant to show up in search results.
    robots: { index: false },
  };
}

export default async function SharedResumePage({
  params,
}: {
  params: Promise<{ shareId: string }>;
}) {
  const { shareId } = await params;
  const resume = await loadSharedResume(shareId);

  if (!resume) {
    notFound();
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-6 px-6 py-12">
      <div className="w-full max-w-2xl">
        <ResumePreview
          personalDetails={resume.personalDetails}
          employment={resume.employment}
          education={resume.education}
          skills={resume.skills}
          customSections={resume.customSections}
          sectionOrder={resume.sectionOrder ?? defaultSectionOrder}
          templateId={resume.templateId ?? "minimal"}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Made with{" "}
        <Link href="/" className="underline underline-offset-4">
          Jovra
        </Link>
      </p>
    </main>
  );
}
