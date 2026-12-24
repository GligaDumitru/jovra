"use client";

import Link from "next/link";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { useAppText } from "@/lib/i18n/app-text";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useAppText("Errors");
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="t-h1">{t("title")}</h1>
      <p className="t-body max-w-md text-muted-foreground">{t("description")}</p>
      <div className="flex gap-3">
        <Button variant="outline" onClick={() => reset()}>
          {t("tryAgain")}
        </Button>
        <Button nativeButton={false} render={<Link href="/">{t("backHome")}</Link>} />
      </div>
    </main>
  );
}
