import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BuilderRouteSkeleton } from "@/components/builder/builder-route-skeleton";
import { BuilderShell } from "@/components/builder/builder-shell";
import { ClearAnonDraftCookie } from "@/components/builder/clear-anon-draft-cookie";
import { getBuilderLabels } from "@/lib/resume/builder-labels";
import { getAllDocumentMessages } from "@/lib/resume/document-messages";
import { resolveSectionVersions } from "@/lib/resume/section-versions";
import { getBuilderResume, resolveLinks, resolvePersonalDetails } from "@/lib/resume/service";
import {
  DEFAULT_RESUME_NAME,
  defaultLayoutSettings,
  defaultSectionOrder,
  defaultTextSettings,
} from "@/lib/validations/resume";

// The tab title in the UI locale (spec 0013).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return { title: t("builder"), robots: { index: false } };
}

// Every save action is scoped to this exact resumeId, never an ambiguous
// "whichever resume matches this user" — getActiveResume checks ownership
// and 404s rather than falling back to a different resume.
export default function BuilderResumePage({ params }: { params: Promise<{ resumeId: string }> }) {
  return (
    <Suspense fallback={<BuilderRouteSkeleton />}>
      <BuilderData params={params} />
    </Suspense>
  );
}

async function BuilderData({ params }: { params: Promise<{ resumeId: string }> }) {
  const { resumeId } = await params;
  const [{ resume, anonDraftClaimed }, labels, documentMessages] = await Promise.all([
    getBuilderResume(resumeId),
    getBuilderLabels(),
    getAllDocumentMessages(),
  ]);
  if (!resume) {
    notFound();
  }

  return (
    <>
      {anonDraftClaimed && <ClearAnonDraftCookie />}
      <BuilderShell
        resumeId={resumeId}
        labels={labels}
        initialName={resume.name ?? DEFAULT_RESUME_NAME}
        initialPersonalDetails={resolvePersonalDetails(resume.personalDetails)}
        initialLinks={resolveLinks(resume)}
        initialEmployment={resume.employment ?? []}
        initialEducation={resume.education ?? []}
        initialSkills={resume.skills ?? []}
        initialSkillsShowLevel={resume.skillsShowLevel ?? true}
        initialLanguages={resume.languages ?? []}
        initialLanguagesShowLevel={resume.languagesShowLevel ?? true}
        initialCustomSections={resume.customSections ?? []}
        initialSectionOrder={resume.sectionOrder ?? defaultSectionOrder}
        initialTemplateId={resume.templateId ?? "minimal"}
        initialAccentColor={resume.accentColor ?? null}
        initialTextSettings={resume.textSettings ?? defaultTextSettings}
        initialLayoutSettings={resume.layoutSettings ?? defaultLayoutSettings}
        initialDocumentLanguage={resume.documentLanguage}
        documentMessages={documentMessages}
        initialShareId={resume.shareId ?? null}
        initialShareExpiresAt={
          resume.shareExpiresAt ? new Date(resume.shareExpiresAt).toISOString() : null
        }
        initialSharingEnabled={resume.sharingEnabled ?? false}
        initialSectionVersions={resolveSectionVersions(resume.sectionVersions)}
      />
    </>
  );
}
