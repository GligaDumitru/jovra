import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Suspense } from "react";

import { JovraMark } from "@/components/brand/jovra-mark";
import { HeaderAuthSection } from "@/components/header-auth-section";
import { HeaderNavLink } from "@/components/header-nav-link";
import { LanguageSwitcher } from "@/components/language-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { LoadingBars } from "@/components/ui/loading";
import { NavItem } from "@/components/ui/nav-item";

// Small, isolated dynamic leaf (locale cookie read) inside the same
// Suspense boundary HeaderNavLink already needed for usePathname — costs
// nothing extra, same reasoning as HeaderAuthSection's own session read.
async function BuilderLabel() {
  const t = await getTranslations("Header");
  return t("builder");
}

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
        {/* Resume Builder restyle (docs/restyle-backlog.md, Epic 4's
        NavItem primitive) — its own local Suspense boundary, same
        reasoning as HeaderAuthSection's below: usePathname (inside
        HeaderNavLink) needs one to keep every route's static shell under
        Cache Components. Static fallback is NavItem itself with
        active=false, the correct assumption for a prerendered shell. */}
        <Suspense fallback={<NavItem href="/builder">Builder</NavItem>}>
          <HeaderNavLink href="/builder">
            <BuilderLabel />
          </HeaderNavLink>
        </Suspense>
        <ThemeToggle />
        <Suspense fallback={null}>
          <LanguageSwitcher />
        </Suspense>
        {/* LoadingBars (docs/restyle-backlog.md, Epic 4) — named in that
        component's own doc comment as the intended first usage site. */}
        <Suspense fallback={<LoadingBars className="h-8 items-center" />}>
          <HeaderAuthSection />
        </Suspense>
      </div>
    </header>
  );
}
