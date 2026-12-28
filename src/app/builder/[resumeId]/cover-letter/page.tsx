import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BuilderRouteSkeleton } from "@/components/builder/builder-route-skeleton";
import { ClearAnonDraftCookie } from "@/components/builder/clear-anon-draft-cookie";
import { CoverLetterShell } from "@/components/builder/cover-letter-shell";
import { getExportMessages } from "@/lib/i18n/export-messages";
import { getUiText } from "@/lib/i18n/ui-text";
import { UiTextProvider } from "@/lib/i18n/ui-text-context";
import { getDocumentText } from "@/lib/resume/document-messages";
import { resolveSectionVersions } from "@/lib/resume/section-versions";
import { getBuilderResume, resolveLinks, resolvePersonalDetails } from "@/lib/resume/service";
import { defaultCoverLetter } from "@/lib/validations/resume";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("coverLetter"), robots: { index: false } };
}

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
  const [{ resume, anonDraftClaimed }, exportMessages, uiText] = await Promise.all([
    getBuilderResume(resumeId),
    getExportMessages(),
    getUiText(["Builder"]),
  ]);
  if (!resume) {
    notFound();
  }
  const documentText = await getDocumentText(resume.documentLanguage);

  return (
    <>
      {anonDraftClaimed && <ClearAnonDraftCookie />}
      <UiTextProvider value={uiText}>
        <CoverLetterShell
          resumeId={resumeId}
          initialCoverLetter={resume.coverLetter ?? defaultCoverLetter}
          personalDetails={resolvePersonalDetails(resume.personalDetails)}
          links={resolveLinks(resume)}
          exportMessages={exportMessages}
          documentText={documentText}
          initialSectionVersions={resolveSectionVersions(resume.sectionVersions)}
        />
      </UiTextProvider>
    </>
  );
}
