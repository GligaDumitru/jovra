import Link from "next/link";
import { Suspense } from "react";

import { JovraMark } from "@/components/brand/jovra-mark";
import { HeaderAuthSection } from "@/components/header-auth-section";
import { LoadingSkeleton } from "@/components/ui/loading";

// Theme/language controls live inside HeaderAuthSection now — signed-out
// visitors still see them there directly; signed-in ones get them inside
// the account dropdown (AccountNav) instead. Keeps this shell down to the
// wordmark plus one auth-dependent slot, not a growing row of standalone
// controls.
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b bg-background px-6">
      <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <JovraMark size={22} />
        Jovra
      </Link>
      <div className="flex items-center gap-3">
        <Suspense fallback={<HeaderAuthSectionSkeleton />}>
          <HeaderAuthSection />
        </Suspense>
      </div>
    </header>
  );
}

function HeaderAuthSectionSkeleton() {
  return (
    <div className="flex items-center gap-3">
      <LoadingSkeleton className="h-8 w-20 rounded-full" />
    </div>
  );
}
