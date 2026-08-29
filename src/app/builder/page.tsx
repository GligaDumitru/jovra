import type { Metadata } from "next";
import { Suspense } from "react";

import { BuilderShell } from "@/components/builder/builder-shell";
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
  const resume = await getActiveResume();

  return (
    <BuilderShell
      initialName={resume?.name ?? DEFAULT_RESUME_NAME}
      initialPersonalDetails={resolvePersonalDetails(resume?.personalDetails)}
      initialLinks={resume ? resolveLinks(resume) : []}
      initialEmployment={resume?.employment ?? []}
      initialEducation={resume?.education ?? []}
      initialSkills={resume?.skills ?? []}
      initialLanguages={resume?.languages ?? []}
      initialCustomSections={resume?.customSections ?? []}
      initialSectionOrder={resume?.sectionOrder ?? defaultSectionOrder}
      initialTemplateId={resume?.templateId ?? "minimal"}
      initialAccentColor={resume?.accentColor ?? null}
      initialTextSettings={resume?.textSettings ?? defaultTextSettings}
      initialLayoutSettings={resume?.layoutSettings ?? defaultLayoutSettings}
      initialShareId={resume?.shareId ?? null}
      initialSharingEnabled={resume?.sharingEnabled ?? false}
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
