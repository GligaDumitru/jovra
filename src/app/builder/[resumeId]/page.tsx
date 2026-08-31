import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BuilderShell } from "@/components/builder/builder-shell";
import { getBuilderLabels } from "@/lib/resume/builder-labels";
import { getActiveResume, resolveLinks, resolvePersonalDetails } from "@/lib/resume/service";
import {
  DEFAULT_RESUME_NAME,
  defaultLayoutSettings,
  defaultSectionOrder,
  defaultTextSettings,
} from "@/lib/validations/resume";

export const metadata: Metadata = {
  title: "Builder",
  robots: { index: false },
};

// Epic 7 — the explicit multi-document entry point: every save action a
// descendant of BuilderShell makes is scoped to this exact resumeId (see
// resume-id-context.tsx), never the ambiguous "whichever resume happens
// to match this user" the old no-id /builder route would otherwise become
// once someone has more than one. getActiveResume already does the
// ownership check (userId must match, resume must not be archived) —
// this route 404s rather than silently falling back to a different
// resume if the id doesn't resolve.
export default function BuilderResumePage({ params }: { params: Promise<{ resumeId: string }> }) {
  return (
    <Suspense fallback={<BuilderSkeleton />}>
      <BuilderData params={params} />
    </Suspense>
  );
}

async function BuilderData({ params }: { params: Promise<{ resumeId: string }> }) {
  const { resumeId } = await params;
  const [resume, labels] = await Promise.all([getActiveResume(resumeId), getBuilderLabels()]);
  if (!resume) {
    notFound();
  }

  return (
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
      initialShareId={resume.shareId ?? null}
      initialSharingEnabled={resume.sharingEnabled ?? false}
      initialUpdatedAt={resume.updatedAt ? resume.updatedAt.toISOString() : null}
    />
  );
}

function BuilderSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-8 px-6 py-8 lg:flex-row lg:gap-12">
      <div className="h-96 flex-1 animate-pulse rounded-lg bg-muted/50" />
      <div className="h-96 flex-1 animate-pulse rounded-lg bg-muted/50" />
    </div>
  );
}
