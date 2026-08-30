"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { saveResumeNameAction } from "@/app/actions/resume";
import { useResumeId } from "@/lib/resume/resume-id-context";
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
  const resumeId = useResumeId();
  useAutosave(name, (value) => saveResumeNameAction(value, resumeId));

  const searchParams = useSearchParams();
  const activeTab = searchParams.get("tab") === "customize" ? "customize" : "edit";
  // Epic 7 — the anon-draft /builder route has no id in the URL at all;
  // the signed-in /builder/[resumeId] route needs it on every tab link so
  // switching tabs (or reloading) doesn't lose which document you're on.
  const basePath = resumeId ? `/builder/${resumeId}` : "/builder";

  return (
    <div className="flex h-14 items-center justify-between gap-4 border-b px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3 sm:flex-none">
        {resumeId && (
          <Link
            href="/dashboard"
            className="shrink-0 text-sm text-muted-foreground hover:text-foreground"
          >
            My resumes
          </Link>
        )}
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="Document name"
          className="min-w-0 flex-1 truncate rounded px-1 text-sm font-medium outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-none"
        />
      </div>
      <div className="flex items-center gap-1">
        <Link
          href={`${basePath}?tab=edit`}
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
          href={`${basePath}?tab=customize`}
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
