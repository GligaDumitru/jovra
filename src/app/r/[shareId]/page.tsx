import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LoadingSkeleton } from "@/components/ui/loading";
import { DEFAULT_LOCALE } from "@/i18n/locales";
import { getDocumentText } from "@/lib/resume/document-messages";

import { getUiText } from "@/lib/i18n/ui-text";
import { UiTextProvider } from "@/lib/i18n/ui-text-context";
import { loadSharedResume } from "./load-shared-resume";
import { size } from "./opengraph-image";

import { SharedResumeViewer } from "./shared-resume-viewer";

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
  // The social image's alt text is document text, in the resume's own
  // language (spec 0013, AC-7). Set here because only the page can read the
  // row; page metadata wins over the opengraph-image file's own tags.
  const { messages } = await getDocumentText(resume.documentLanguage ?? DEFAULT_LOCALE);

  return {
    title: name,
    description: resume.personalDetails.headline || `View ${name}'s resume on Jovra.`,
    openGraph: {
      images: [{ url: `/r/${shareId}/opengraph-image`, ...size, alt: messages.defaultName }],
    },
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
  const [resume, uiText] = await Promise.all([loadSharedResume(shareId), getUiText(["Builder"])]);

  if (!resume) {
    notFound();
  }
  // An entry cached before spec 0013 has no language: it prints in English.
  const { language, messages } = await getDocumentText(resume.documentLanguage ?? DEFAULT_LOCALE);

  return (
    <main className="flex flex-1 flex-col items-center gap-6 bg-canvas px-6 py-12">
      {/* Already cleaned, with the hidden private fields stripped, by the
          loader: this prop is sent to every visitor. */}
      <UiTextProvider value={uiText}>
        <SharedResumeViewer {...resume} documentLanguage={language} documentMessages={messages} />
      </UiTextProvider>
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
