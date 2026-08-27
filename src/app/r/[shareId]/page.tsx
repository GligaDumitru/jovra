import Link from "next/link";
import { notFound } from "next/navigation";

import { ResumePreview } from "@/components/builder/resume-preview";
import { getSharedResume } from "@/lib/resume/service";
import { defaultSectionOrder } from "@/lib/validations/resume";

export default async function SharedResumePage({
  params,
}: {
  params: Promise<{ shareId: string }>;
}) {
  const { shareId } = await params;
  const resume = await getSharedResume(shareId);

  if (!resume) {
    notFound();
  }

  return (
    <main className="flex flex-1 flex-col items-center gap-6 px-6 py-12">
      <div className="w-full max-w-2xl">
        <ResumePreview
          personalDetails={resume.personalDetails}
          employment={resume.employment}
          education={resume.education}
          skills={resume.skills}
          customSections={resume.customSections}
          sectionOrder={resume.sectionOrder ?? defaultSectionOrder}
          templateId={resume.templateId ?? "minimal"}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Made with{" "}
        <Link href="/" className="underline underline-offset-4">
          Jovra
        </Link>
      </p>
    </main>
  );
}
