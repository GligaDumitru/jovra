import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { BuilderShell } from "@/components/builder/builder-shell";
import { getBuilderLabels } from "@/lib/resume/builder-labels";
import {
  getActiveResume,
  resolveDefaultResumeId,
  resolveLinks,
  resolvePersonalDetails,
} from "@/lib/resume/service";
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

// The resume read depends on the session/anon cookie, so it's isolated in
// its own Suspense boundary — that's the only part of this route that can't
// join the static shell under Cache Components.
export default function BuilderPage() {
  return (
    <Suspense fallback={<BuilderSkeleton />}>
      <BuilderData />
    </Suspense>
  );
}

async function BuilderData() {
  // Epic 7 — this no-id route stays exactly as it always worked for a
  // signed-out anon draft (single document, no id in the URL at all), but
  // a signed-in user is redirected to their default resume's real
  // /builder/[resumeId] URL — every mutating action from then on operates
  // against an explicit id, never the ambiguous "whichever resume happens
  // to match {userId}" the old no-id path would otherwise become once
  // someone has more than one resume.
  const defaultResumeId = await resolveDefaultResumeId();
  if (defaultResumeId) {
    redirect(`/builder/${defaultResumeId}`);
  }

  const [resume, labels] = await Promise.all([getActiveResume(), getBuilderLabels()]);

  return (
    <BuilderShell
      labels={labels}
      initialName={resume?.name ?? DEFAULT_RESUME_NAME}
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
      initialShareId={resume?.shareId ?? null}
      initialSharingEnabled={resume?.sharingEnabled ?? false}
      initialUpdatedAt={resume?.updatedAt ? resume.updatedAt.toISOString() : null}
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
