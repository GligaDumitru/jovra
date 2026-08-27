import { Suspense } from "react";

import { HomeCta } from "@/components/home-cta";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">Build a resume worth sharing.</h1>
      <p className="max-w-md text-muted-foreground">
        Jovra helps you put together a resume, cover letter, and career story you&apos;re proud
        of.
      </p>
      <Suspense fallback={<div className="h-8 w-56" />}>
        <HomeCta />
      </Suspense>
    </main>
  );
}
