import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";
import { DEFAULT_LOCALE, type Locale } from "@/i18n/locales";

// The locale cookie makes the text dynamic, so it streams behind Suspense;
// the static shell holds the English text (an explicit locale reads no
// cookie), same trade the home page makes.
export default function NotFound() {
  return (
    <Suspense fallback={<NotFoundBody locale={DEFAULT_LOCALE} />}>
      <NotFoundBody />
    </Suspense>
  );
}

async function NotFoundBody({ locale }: { locale?: Locale }) {
  const t = await getTranslations({ locale: locale ?? (await getLocale()), namespace: "Errors" });
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      {/* t-editorial (Instrument Serif) is meant for at most one editorial
      statement per page — this "404" digit is exactly that use, per the
      brand spec's own explicit mock (76px, accent color). */}
      <p className="t-editorial text-[76px] text-primary" aria-hidden="true">
        404
      </p>
      <h1 className="t-h2">{t("notFoundTitle")}</h1>
      <p className="t-body max-w-md text-muted-foreground">{t("notFoundDescription")}</p>
      <Button
        variant="outline"
        nativeButton={false}
        render={<Link href="/">{t("backHome")}</Link>}
      />
    </main>
  );
}
