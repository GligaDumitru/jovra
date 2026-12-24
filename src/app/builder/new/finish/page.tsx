import { redirect } from "next/navigation";
import { Suspense } from "react";

import { LoadingBars } from "@/components/ui/loading";
import { getUiLocale } from "@/lib/i18n/ui-locale";
import { consumeRateLimitForCaller } from "@/lib/rate-limit";
import { createResumeFromOnboarding } from "@/lib/resume/service";
import { onboardingResumeParamsSchema } from "@/lib/validations/resume";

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

  // A GET that creates a document, which only Auth.js's post-sign-in
  // redirect is supposed to reach — but nothing stops a third-party page
  // from pointing an <img> or a reloading iframe at it, and every hit
  // would land one more resume in whichever account the visitor happens
  // to be signed into. Metered per account (the signup bucket, since this
  // is the tail of that flow and one hit per new account is its whole
  // legitimate shape), so the ceiling is a cluttered dashboard rather
  // than unbounded documents. Over the limit we send them to the
  // dashboard: they are signed in, and their earlier resume is there.
  const limit = await consumeRateLimitForCaller("signup");
  if (!limit.allowed) {
    redirect("/dashboard");
  }

  // The seed values are query parameters. `finishOnboardingAction` — the
  // same handoff for a visitor who was already signed in — validates them;
  // here they used to be passed through untouched, so a crafted link could
  // store a name or email of any length, past the 120 characters every
  // other write path enforces.
  const seed = onboardingResumeParamsSchema.parse({
    templateId: params.template,
    fullName: params.name,
    email: params.email,
  });

  const id = await createResumeFromOnboarding(seed, await getUiLocale());

  redirect(`/builder/${id}`);
  return null;
}
