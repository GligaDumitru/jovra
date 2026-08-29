"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { saveResumeNameAction } from "@/app/actions/resume";
import { useAutosave } from "@/lib/resume/use-autosave";
import { cn } from "@/lib/utils";

// Second header row, specific to /builder — the global SiteHeader (logo,
// theme toggle, sign in/register) stays exactly as-is above it, since
// losing sign-in access here would break the anon-draft-then-register
// story this app is built around. Not a full replacement of the generic
// header the way the reference product does it; a deliberate, smaller
// deviation to avoid that regression. h-14, an explicit height (not
// auto-from-padding) for the same reason SiteHeader has h-16 — builder-
// shell.tsx's independent-scroll height math (Epic 16) needs a known
// constant to subtract via calc(), not a value that could silently drift.
export function BuilderHeaderBar({ initialName }: { initialName: string }) {
  const [name, setName] = useState(initialName);
  useAutosave(name, saveResumeNameAction);

  const searchParams = useSearchParams();
  const activeTab = searchParams.get("tab") === "customize" ? "customize" : "edit";

  return (
    <div className="flex h-14 items-center justify-between gap-4 border-b px-6">
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label="Document name"
        className="min-w-0 flex-1 truncate rounded px-1 text-sm font-medium outline-none hover:bg-muted focus-visible:bg-muted sm:flex-none"
      />
      <div className="flex items-center gap-1">
        <Link
          href="/builder?tab=edit"
          className={cn(
            "rounded-md px-3 py-1.5 text-sm font-medium",
            activeTab === "edit"
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Edit
        </Link>
        <Link
          href="/builder?tab=customize"
          className={cn(
            "rounded-md px-3 py-1.5 text-sm font-medium",
            activeTab === "customize"
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Customize
        </Link>
      </div>
    </div>
  );
}
