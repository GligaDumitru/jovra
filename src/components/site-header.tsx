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
    // sticky top-0 (Website hero rebuild, docs/restyle-backlog.md Epic 6):
    // harmless on /builder, which already constrains the whole page to not
    // scroll in the first place (Epic 16a) — sticky only ever matters on
    // pages that do scroll, like the marketing hero.
    <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b bg-background px-6">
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
