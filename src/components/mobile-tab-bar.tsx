"use client";

import { FileTextIcon, PlusIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { createResumeAction } from "@/app/actions/resume";
import { cn } from "@/lib/utils";

// Contextual bottom tab bar for the dashboard/account route group — the
// mobile-native redesign's answer to "no persistent way to navigate
// without going back through the desktop-only SiteHeader row." Deliberately
// scoped to just these two routes rather than a global site-wide bar: the
// builder route group already has its own mode-switcher (Edit/Preview/
// Customize, see builder-header-bar.tsx, Phase 2) and marketing/auth pages
// have nothing to navigate between. "+ New" calls the exact same
// createResumeAction() dashboard-shell.tsx's own "New resume" button
// calls — no duplicate creation logic, just a second entry point to it.
//
// English-only for now, unlike the rest of this app's real i18n coverage —
// wiring translated labels through here would mean making the root layout
// async to resolve them server-side and threading them down, a bigger
// lift than this component's own scope; same deliberate, documented
// boundary this project already accepts for CoverLetterShell's deep field
// labels. Flagged as a real gap, not an oversight.
const TAB_BAR_ROUTES = ["/dashboard", "/account"];

export function MobileTabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  const active = TAB_BAR_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
  if (!active) {
    return null;
  }

  async function handleCreate() {
    setCreating(true);
    const result = await createResumeAction();
    setCreating(false);
    if (!("error" in result)) {
      router.push(`/builder/${result.id}`);
    }
  }

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t bg-background pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <Link
        href="/dashboard"
        className={cn(
          "t-caption flex flex-col items-center gap-1 px-4 py-1 font-medium",
          pathname === "/dashboard" ? "text-foreground" : "text-muted-foreground",
        )}
      >
        <FileTextIcon className="size-5" aria-hidden="true" />
        Resumes
      </Link>
      <button
        type="button"
        onClick={handleCreate}
        disabled={creating}
        // Distinct from dashboard-shell.tsx's own "New resume" button
        // (still in the DOM below lg, just CSS-hidden) — two on-screen
        // controls sharing one accessible name would be indistinguishable
        // to a screen reader.
        aria-label="Create new resume"
        className="-mt-6 flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg disabled:opacity-50"
      >
        <PlusIcon className="size-6" aria-hidden="true" />
      </button>
      <Link
        href="/account"
        className={cn(
          "t-caption flex flex-col items-center gap-1 px-4 py-1 font-medium",
          pathname === "/account" ? "text-foreground" : "text-muted-foreground",
        )}
      >
        <UserIcon className="size-5" aria-hidden="true" />
        Account
      </Link>
    </nav>
  );
}
