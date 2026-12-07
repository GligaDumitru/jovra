import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { HomeCta } from "@/components/home-cta";
import { HomeCtaButtons } from "@/components/marketing/home-cta-buttons";
import { ResumeMock } from "@/components/marketing/resume-mock";
import enMessages from "../../messages/en.json";

// The static shell cannot call getTranslations — that reads the locale
// cookie, and there is no request at build time. en.json is the
// DEFAULT_LOCALE message set, so importing it directly gives the shell the
// same strings a default-locale visitor gets, without a second copy of the
// copy living in this file.
const marketing = enMessages.Marketing;

export default function Home() {
  return (
    <main className="flex flex-1 flex-col px-6 py-14 md:py-18">
      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-(--rhythm-2xl) md:grid-cols-[1.05fr_0.95fr]">
        <Suspense fallback={<HeroCopyFallback />}>
          <HeroCopy />
        </Suspense>

        <ResumeMock
          labels={{
            experience: marketing.previewExperience,
            skills: marketing.previewSkills,
          }}
        />
      </div>
    </main>
  );
}

async function HeroCopy() {
  const t = await getTranslations("Marketing");
  return (
    <HeroCopyLayout
      eyebrow={t("eyebrow")}
      headline={t("headline")}
      description={t("description")}
      cta={<HomeCta />}
    />
  );
}

// Prerendered into the static shell, so everything here has to be something
// that can exist without a request: en.json's strings rather than
// getTranslations, and HomeCtaButtons with no session promise. Shares
// HeroCopyLayout with the streamed version so the swap costs no layout
// shift.
function HeroCopyFallback() {
  return (
    <HeroCopyLayout
      eyebrow={marketing.eyebrow}
      headline={marketing.headline}
      description={marketing.description}
      cta={<HomeCtaButtons />}
    />
  );
}

function HeroCopyLayout({
  eyebrow,
  headline,
  description,
  cta,
}: {
  eyebrow: string;
  headline: string;
  description: string;
  cta: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-6">
      <p className="t-body text-primary">{eyebrow}</p>
      <h1 className="t-display text-foreground">{headline}</h1>
      <p className="t-body max-w-md text-muted-foreground">{description}</p>
      {cta}
    </div>
  );
}
