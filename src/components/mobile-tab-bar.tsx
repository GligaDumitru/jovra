"use client";

import { FileTextIcon, PlusIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { createResumeAction } from "@/app/actions/resume";
import { cn } from "@/lib/utils";

// Scoped to just dashboard/account rather than a global bar — the builder
// route group has its own mode-switcher, and marketing/auth pages have
// nothing to navigate between. "+ New" calls the same createResumeAction()
// dashboard-shell.tsx's own button does.
//
// English-only for now — wiring translated labels through here means
// making the root layout async to resolve them server-side, a bigger lift
// than this component's scope. A real gap, not an oversight.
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
        // Distinct from dashboard-shell.tsx's own "New resume" button (still
        // in the DOM below lg, just CSS-hidden) — same accessible name would
        // be indistinguishable to a screen reader.
        aria-label="Create new resume"
        // size-11 (44px), not the previous size-12 (48px) — matches
        // Button's own icon-lg token exactly rather than a second,
        // unexplained one-off value; see ai-tools-fab.tsx for the other
        // half of this fix.
        className="-mt-6 flex size-11 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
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
