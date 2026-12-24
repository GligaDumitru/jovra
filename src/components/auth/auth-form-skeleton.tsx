import { getTranslations } from "next-intl/server";

import { LoadingSkeleton } from "@/components/ui/loading";
import { DEFAULT_LOCALE } from "@/i18n/locales";

// Sized to match a typical auth form: title, `fields` label+input pairs
// (input height matches input.tsx/button.tsx's shared 38px), submit button.
//
// `titleKey` is the `Auth` key of the page's heading, always shown in English
// (an explicit locale never reads the cookie, so the static shell can hold
// it). Pass it wherever the real heading is unconditional: these pages put their whole body behind one
// Suspense boundary (the locale cookie makes it dynamic), so without it
// the static shell contains no text at all and the largest contentful
// paint cannot happen until the streamed chunk lands — measured at 3.1s
// against 1.0s for the home page, which already does this via
// HeroCopyFallback. A translated visitor sees the English heading swap
// to theirs as the body streams in, same trade the home page makes. Left
// off where the heading depends on data the fallback can't know (an
// invalid reset token renders a different title entirely).
export async function AuthFormSkeleton({
  fields,
  titleKey,
}: {
  fields: number;
  titleKey?: "signInTitle" | "createAccountTitle" | "resetPasswordTitle";
}) {
  const t = await getTranslations({ locale: DEFAULT_LOCALE, namespace: "Auth" });
  return (
    <div className="flex w-full flex-col items-center gap-6">
      {titleKey ? (
        // Same element and classes the real body renders, so the heading
        // keeps its position when the streamed version replaces it.
        <h1 className="t-h2">{t(titleKey)}</h1>
      ) : (
        <LoadingSkeleton className="h-7 w-48" />
      )}
      <div className="flex w-full max-w-sm flex-col gap-4">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <LoadingSkeleton className="h-3.5 w-16" />
            <LoadingSkeleton className="h-[38px] w-full" />
          </div>
        ))}
        <LoadingSkeleton className="h-[38px] w-full" />
      </div>
    </div>
  );
}
