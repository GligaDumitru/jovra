import { redirect } from "next/navigation";
import { Suspense } from "react";

import { LoadingBars } from "@/components/ui/loading";
import { createResumeFromOnboarding } from "@/lib/resume/service";
import { TEMPLATE_IDS, type TemplateId } from "@/lib/validations/resume";

type FinishSearchParams = Promise<{ template?: string; name?: string; email?: string }>;

// claimEmailAction's redirectTo lands here once a real session exists —
// createResumeFromOnboarding requires one, so this never runs anonymously.
// Always redirects; the fallback only shows during the brief streaming
// window Cache Components requires.
export default function OnboardingFinishPage({
  searchParams,
}: {
  searchParams: FinishSearchParams;
}) {
  return (
    <Suspense fallback={<LoadingBars className="mx-auto mt-20" />}>
      <OnboardingFinishData searchParams={searchParams} />
    </Suspense>
  );
}

async function OnboardingFinishData({ searchParams }: { searchParams: FinishSearchParams }) {
  const params = await searchParams;
  const templateId = TEMPLATE_IDS.includes(params.template as TemplateId)
    ? (params.template as TemplateId)
    : "minimal";

  const id = await createResumeFromOnboarding({
    templateId,
    fullName: params.name ?? "",
    email: params.email ?? "",
  });

  redirect(`/builder/${id}`);
  return null;
}
