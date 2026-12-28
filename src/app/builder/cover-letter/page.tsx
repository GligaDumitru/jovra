import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { BuilderRouteSkeleton } from "@/components/builder/builder-route-skeleton";
import { CoverLetterShell } from "@/components/builder/cover-letter-shell";
import { getExportMessages } from "@/lib/i18n/export-messages";
import { getUiLocale } from "@/lib/i18n/ui-locale";
import { getUiText } from "@/lib/i18n/ui-text";
import { UiTextProvider } from "@/lib/i18n/ui-text-context";
import { getDocumentText } from "@/lib/resume/document-messages";
import { resolveSectionVersions } from "@/lib/resume/section-versions";
import {
  getActiveResume,
  resolveDefaultResumeId,
  resolveLinks,
  resolvePersonalDetails,
} from "@/lib/resume/service";
import { defaultCoverLetter } from "@/lib/validations/resume";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("coverLetter"), robots: { index: false } };
}

export default function CoverLetterPage() {
  return (
    <Suspense fallback={<BuilderRouteSkeleton />}>
      <CoverLetterData />
    </Suspense>
  );
}

async function CoverLetterData() {
  // Same redirect-to-explicit-id reasoning as /builder/page.tsx.
  const uiLocale = await getUiLocale();
  const defaultResumeId = await resolveDefaultResumeId(uiLocale);
  if (defaultResumeId) {
    redirect(`/builder/${defaultResumeId}/cover-letter`);
  }

  const [resume, exportMessages, uiText] = await Promise.all([
    getActiveResume(),
    getExportMessages(),
    getUiText(["Builder"]),
  ]);
  const documentText = await getDocumentText(resume?.documentLanguage ?? uiLocale);

  return (
    <UiTextProvider value={uiText}>
      <CoverLetterShell
        initialCoverLetter={resume?.coverLetter ?? defaultCoverLetter}
        personalDetails={resolvePersonalDetails(resume?.personalDetails)}
        links={resume ? resolveLinks(resume) : []}
        exportMessages={exportMessages}
        documentText={documentText}
        initialSectionVersions={resolveSectionVersions(resume?.sectionVersions)}
      />
    </UiTextProvider>
  );
}
