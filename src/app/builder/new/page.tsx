import type { Metadata } from "next";
import { Suspense } from "react";

import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { LoadingSkeleton } from "@/components/ui/loading";
import { getSession } from "@/lib/auth/dal";
import { TEMPLATE_IDS, type TemplateId } from "@/lib/validations/resume";

export const metadata: Metadata = {
  title: "Create your resume",
  robots: { index: false },
};

type OnboardingSearchParams = Promise<{ step?: string; template?: string }>;

// Reached from the header/homepage "Create my resume" CTA, and from
// GitHub's OAuth redirect back into the "name" step (see
// onboarding-wizard.tsx's social step — the template choice survives that
// full-page round trip via these same two query params, not client state).
export default function OnboardingPage({ searchParams }: { searchParams: OnboardingSearchParams }) {
  return (
    <Suspense fallback={<OnboardingSkeleton />}>
      <OnboardingData searchParams={searchParams} />
    </Suspense>
  );
}

async function OnboardingData({ searchParams }: { searchParams: OnboardingSearchParams }) {
  const [session, params] = await Promise.all([getSession(), searchParams]);

  const initialTemplate = TEMPLATE_IDS.includes(params.template as TemplateId)
    ? (params.template as TemplateId)
    : null;
  const initialStep = params.step === "name" && initialTemplate ? "name" : "template";

  return (
    <OnboardingWizard
      initialStep={initialStep}
      initialTemplate={initialTemplate}
      signedIn={!!session?.user}
      signedInEmail={session?.user?.email ?? null}
      signedInName={session?.user?.name ?? null}
    />
  );
}

function OnboardingSkeleton() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <LoadingSkeleton className="h-7 w-56" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <LoadingSkeleton key={i} className="h-52 w-full rounded-lg" />
        ))}
      </div>
    </main>
  );
}
