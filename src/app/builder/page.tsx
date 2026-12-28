import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { BuilderRouteSkeleton } from "@/components/builder/builder-route-skeleton";
import { BuilderShell } from "@/components/builder/builder-shell";
import type { Locale } from "@/i18n/locales";
import { getUiLocale } from "@/lib/i18n/ui-locale";
import { getBuilderLabels } from "@/lib/resume/builder-labels";
import { getAllDocumentMessages } from "@/lib/resume/document-messages";
import { resolveSectionVersions } from "@/lib/resume/section-versions";
import {
  getActiveResume,
  resolveDefaultResumeId,
  resolveLinks,
  resolvePersonalDetails,
} from "@/lib/resume/service";
import {
  defaultLayoutSettings,
  defaultSectionOrder,
  defaultTextSettings,
} from "@/lib/validations/resume";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("builder"), robots: { index: false } };
}

// The resume read depends on the session/anon cookie, so it's isolated in
// its own Suspense boundary — that's the only part of this route that can't
// join the static shell under Cache Components.
export default function BuilderPage() {
  return (
    <Suspense fallback={<BuilderRouteSkeleton />}>
      <BuilderData />
    </Suspense>
  );
}

async function BuilderData() {
  // This no-id route stays the signed-out anon draft; a signed-in user is
  // redirected to their default resume's real /builder/[resumeId] URL, so
  // every mutating action after that operates against an explicit id.
  const uiLocale = await getUiLocale();
  const defaultResumeId = await resolveDefaultResumeId(uiLocale);
  if (defaultResumeId) {
    redirect(`/builder/${defaultResumeId}`);
  }

  const [resume, labels, documentMessages] = await Promise.all([
    getActiveResume(),
    getBuilderLabels(),
    getAllDocumentMessages(),
  ]);
  // No draft yet: the first save creates it in the UI locale (spec 0013,
  // AC-5), so the preview starts there too.
  const documentLanguage: Locale = resume?.documentLanguage ?? uiLocale;

  return (
    <BuilderShell
      labels={labels}
      initialName={resume?.name ?? documentMessages[documentLanguage].defaultName}
      initialPersonalDetails={resolvePersonalDetails(resume?.personalDetails)}
      initialLinks={resume ? resolveLinks(resume) : []}
      initialEmployment={resume?.employment ?? []}
      initialEducation={resume?.education ?? []}
      initialSkills={resume?.skills ?? []}
      initialSkillsShowLevel={resume?.skillsShowLevel ?? true}
      initialLanguages={resume?.languages ?? []}
      initialLanguagesShowLevel={resume?.languagesShowLevel ?? true}
      initialCustomSections={resume?.customSections ?? []}
      initialSectionOrder={resume?.sectionOrder ?? defaultSectionOrder}
      initialTemplateId={resume?.templateId ?? "minimal"}
      initialAccentColor={resume?.accentColor ?? null}
      initialTextSettings={resume?.textSettings ?? defaultTextSettings}
      initialLayoutSettings={resume?.layoutSettings ?? defaultLayoutSettings}
      initialDocumentLanguage={documentLanguage}
      documentMessages={documentMessages}
      initialShareId={resume?.shareId ?? null}
      initialShareExpiresAt={
        resume?.shareExpiresAt ? new Date(resume?.shareExpiresAt).toISOString() : null
      }
      initialSharingEnabled={resume?.sharingEnabled ?? false}
      initialSectionVersions={resolveSectionVersions(resume?.sectionVersions)}
    />
  );
}
