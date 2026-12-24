"use client";

import { useAppText } from "@/lib/i18n/app-text";

export function SkipLink() {
  const t = useAppText("Common");
  return (
    <a
      href="#main-content"
      className="focus:t-body sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:font-medium focus:text-foreground focus:shadow-lg focus:ring-3 focus:ring-ring/50"
    >
      {t("skipToContent")}
    </a>
  );
}
