import Link from "next/link";
import { Suspense } from "react";

import { JovraMark } from "@/components/brand/jovra-mark";
import { HeaderAuthSection } from "@/components/header-auth-section";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { LoadingSkeleton } from "@/components/ui/loading";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b bg-background px-6">
      <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <JovraMark size={22} />
        Jovra
      </Link>
      <div className="flex items-center gap-3">
        <ThemeToggle />
        <Suspense fallback={<LoadingSkeleton className="h-8 w-40" />}>
          <LanguageSwitcher />
        </Suspense>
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
      <LoadingSkeleton className="h-4 w-20" />
      <LoadingSkeleton className="h-4 w-24" />
      <LoadingSkeleton className="h-8 w-20 rounded-full" />
    </div>
  );
}
