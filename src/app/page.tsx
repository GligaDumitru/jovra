import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { HomeCta } from "@/components/home-cta";
import { LoadingSkeleton } from "@/components/ui/loading";

// Jovra has no multi-page marketing site to nav between, so this reuses
// the existing global SiteHeader as-is rather than inventing nav links to
// pages that don't exist.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col px-6 py-14 md:py-[72px]">
      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-(--rhythm-2xl) md:grid-cols-[1.05fr_0.95fr]">
        {/* HeroCopy is its own dynamic leaf (locale cookie read); the
        fallback is the literal English copy so the common case (default
        locale) streams in with zero visible swap. */}
        <Suspense fallback={<HeroCopyFallback />}>
          <HeroCopy />
        </Suspense>

        {/* Static illustrative mock, not the real ResumePreview — marketing
        decoration, not user data, so it never inverts with the theme. */}
        <div className="elev-2 rounded-canvas bg-canvas p-6" aria-hidden="true">
          <div className="elev-paper mx-auto flex max-w-[380px] flex-col gap-6 rounded-md bg-[#ffffff] p-8">
            <div className="flex flex-col gap-2">
              <div className="h-4 w-2/3 rounded-full bg-[#171614]" />
              <div className="h-2.5 w-1/3 rounded-full bg-[#dcd9d3]" />
            </div>
            <div className="flex flex-col gap-2">
              <p className="t-label border-b-2 border-[#b0552e] pb-1.5 text-[#b0552e]">
                Experience
              </p>
              <div className="h-2 w-full rounded-full bg-[#eae7e2]" />
              <div className="h-2 w-5/6 rounded-full bg-[#eae7e2]" />
              <div className="h-2 w-4/6 rounded-full bg-[#eae7e2]" />
            </div>
            <div className="flex flex-col gap-2">
              <p className="t-label border-b-2 border-[#b0552e] pb-1.5 text-[#b0552e]">Skills</p>
              <div className="flex gap-2">
                <span className="h-5 w-16 rounded-full bg-[#eae7e2]" />
                <span className="h-5 w-20 rounded-full bg-[#eae7e2]" />
                <span className="h-5 w-14 rounded-full bg-[#eae7e2]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

function HomeCtaSkeleton() {
  return (
    <div className="flex gap-3">
      <LoadingSkeleton className="h-11 w-32 rounded-md" />
      <LoadingSkeleton className="h-11 w-28 rounded-md" />
    </div>
  );
}

async function HeroCopy() {
  const t = await getTranslations("Marketing");
  return (
    <div className="flex flex-col items-start gap-6">
      <p className="t-label text-primary">{t("eyebrow")}</p>
      <h1 className="t-display text-foreground">{t("headline")}</h1>
      <p className="max-w-[440px] text-base text-muted-foreground">{t("description")}</p>
      <Suspense fallback={<HomeCtaSkeleton />}>
        <HomeCta />
      </Suspense>
      <p className="t-label text-muted-foreground">{t("trustLine")}</p>
    </div>
  );
}

function HeroCopyFallback() {
  return (
    <div className="flex flex-col items-start gap-6">
      <p className="t-label text-primary">Free resume &amp; cover letter builder</p>
      <h1 className="t-display text-foreground">Build a resume worth sharing.</h1>
      <p className="max-w-[440px] text-base text-muted-foreground">
        Jovra helps you put together a resume, cover letter, and career story you&apos;re proud of —
        live preview as you type, and a real PDF export, not a locked preview.
      </p>
      <Suspense fallback={<HomeCtaSkeleton />}>
        <HomeCta />
      </Suspense>
      <p className="t-label text-muted-foreground">
        Free forever · No credit card · No account required to start
      </p>
    </div>
  );
}
