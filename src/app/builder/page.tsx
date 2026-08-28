import type { Metadata } from "next";

import { BuilderShell } from "@/components/builder/builder-shell";
import { getActiveResume } from "@/lib/resume/service";
import {
  defaultPersonalDetails,
  defaultSectionOrder,
} from "@/lib/validations/resume";

export const metadata: Metadata = {
  title: "Builder",
  robots: { index: false },
};

export default async function BuilderPage() {
  const resume = await getActiveResume();

  return (
    <BuilderShell
      initialPersonalDetails={resume?.personalDetails ?? defaultPersonalDetails}
      initialEmployment={resume?.employment ?? []}
      initialEducation={resume?.education ?? []}
      initialSkills={resume?.skills ?? []}
      initialCustomSections={resume?.customSections ?? []}
      initialSectionOrder={resume?.sectionOrder ?? defaultSectionOrder}
      initialTemplateId={resume?.templateId ?? "minimal"}
      initialShareId={resume?.shareId ?? null}
      initialSharingEnabled={resume?.sharingEnabled ?? false}
    />
  );
}
