import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";

import { LoadingSkeleton } from "@/components/ui/loading";
import {
  getSharedResume,
  resolveLinks,
  resolvePersonalDetails,
  toSharedPersonalDetails,
} from "@/lib/resume/service";
import {
  defaultLayoutSettings,
  defaultSectionOrder,
  defaultTextSettings,
} from "@/lib/validations/resume";

import { SharedResumeViewer } from "./shared-resume-viewer";

// Shared between generateMetadata and the page component below — React's
// cache() dedupes it to a single DB read per request instead of two.
const loadSharedResume = cache((shareId: string) => getSharedResume(shareId));

type ShareParams = Promise<{ shareId: string }>;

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

// shareId isn't known at build time (no generateStaticParams), so the whole
// page is inside a Suspense boundary and serves as its own App Shell.
export default function SharedResumePage({ params }: { params: ShareParams }) {
  return (
    <Suspense fallback={<SharedResumeSkeleton />}>
      <SharedResumeContent params={params} />
    </Suspense>
  );
}

async function SharedResumeContent({ params }: { params: ShareParams }) {
  const { shareId } = await params;
  const resume = await loadSharedResume(shareId);

  if (!resume) {
    notFound();
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-6 bg-canvas px-6 py-12">
      <SharedResumeViewer
        // Same real, pre-existing gap fixed in print/resume/page.tsx —
        // see that file's comment. Hidden private fields are stripped
        // after that, since this prop is sent to every visitor.
        personalDetails={toSharedPersonalDetails(resolvePersonalDetails(resume.personalDetails))}
        links={resolveLinks(resume)}
        employment={resume.employment}
        education={resume.education}
        skills={resume.skills}
        skillsShowLevel={resume.skillsShowLevel ?? true}
        languages={resume.languages ?? []}
        languagesShowLevel={resume.languagesShowLevel ?? true}
        customSections={resume.customSections}
        sectionOrder={resume.sectionOrder ?? defaultSectionOrder}
        templateId={resume.templateId ?? "minimal"}
        accentColor={resume.accentColor ?? null}
        textSettings={resume.textSettings ?? defaultTextSettings}
        layoutSettings={resume.layoutSettings ?? defaultLayoutSettings}
      />
      <p className="t-label text-muted-foreground">
        Made with{" "}
        <Link href="/" className="underline underline-offset-4 hover:text-foreground">
          Jovra
        </Link>
      </p>
    </main>
  );
}

function SharedResumeSkeleton() {
  return (
    <main className="flex flex-1 flex-col items-center gap-6 bg-canvas px-6 py-12">
      <LoadingSkeleton className="h-[600px] w-full max-w-2xl rounded-canvas" />
    </main>
  );
}
