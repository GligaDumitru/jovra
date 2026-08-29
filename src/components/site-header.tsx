import Link from "next/link";
import { Suspense } from "react";

import { JovraMark } from "@/components/brand/jovra-mark";
import { HeaderAuthSection } from "@/components/header-auth-section";
import { ThemeToggle } from "@/components/theme-toggle";

// The session read (HeaderAuthSection) is the only part of this header that
// needs a cookie, so it's the only part in a Suspense boundary — everything
// else stays static and every route keeps its static shell instead of the
// whole app being forced dynamic by a global layout-level session read.
export function SiteHeader() {
  return (
    // h-16 (not auto-height from padding): gives the builder page's
    // independent-scroll layout (Epic 16a) a known, fixed height to
    // subtract via calc() instead of measuring this element with JS.
    <header className="flex h-16 items-center justify-between border-b px-6">
      <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <JovraMark size={22} />
        Jovra
      </Link>
      <div className="flex items-center gap-3">
        <Link href="/builder" className="text-sm text-muted-foreground hover:text-foreground">
          Builder
        </Link>
        <ThemeToggle />
        <Suspense fallback={<div className="h-8 w-32" />}>
          <HeaderAuthSection />
        </Suspense>
      </div>
    </header>
  );
}
