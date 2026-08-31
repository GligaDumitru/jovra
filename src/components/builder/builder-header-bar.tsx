"use client";

import { PencilIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { saveResumeNameAction } from "@/app/actions/resume";
import { Button } from "@/components/ui/button";
import { formatMessage } from "@/lib/i18n/format";
import type { BuilderLabels } from "@/lib/resume/builder-labels";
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
export function BuilderHeaderBar({
  labels,
  initialName,
  allCollapsed,
  onToggleAllCollapsed,
}: {
  labels: BuilderLabels;
  initialName: string;
  // Expand/Collapse-all (Epic 16b) only applies to the Edit tab's
  // collapsible sections — the state itself is owned by BuilderShell (a
  // single toggle needs to see every section at once), passed down here
  // purely so the trigger can live centered in the navbar alongside the
  // Edit/Customize tabs instead of floating above the edit column and
  // eating into the space meant for edit/preview.
  allCollapsed: boolean;
  onToggleAllCollapsed: () => void;
}) {
  const [name, setName] = useState(initialName);
  // The name reads as plain text by default — only a click (or the hover-
  // revealed pencil affordance) switches it into an editable input. The
  // previous always-editable input made every document name look and act
  // like a form field even when nobody was renaming anything.
  const [editing, setEditing] = useState(false);
  const resumeId = useResumeId();
  useAutosave(name, (value) => saveResumeNameAction(value, resumeId));

  const searchParams = useSearchParams();
  const activeTab = searchParams.get("tab") === "customize" ? "customize" : "edit";
  // Epic 7 — the anon-draft /builder route has no id in the URL at all;
  // the signed-in /builder/[resumeId] route needs it on every tab link so
  // switching tabs (or reloading) doesn't lose which document you're on.
  const basePath = resumeId ? `/builder/${resumeId}` : "/builder";
  const coverLetterHref = `${basePath}/cover-letter`;

  return (
    // Direct user feedback: Edit/Customize + Expand-all + Cover letter used
    // to sit in their own row above the edit column, eating vertical space
    // that should go entirely to editing/previewing. Moved here as a
    // centered group instead — equal flex-1 on both outer sections keeps
    // the center group visually centered regardless of how wide the left
    // (rename) or right (currently empty) sections are.
    <div className="flex h-14 items-center gap-4 border-b px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {resumeId && (
          <Link
            href="/dashboard"
            className="t-body shrink-0 text-muted-foreground hover:text-foreground"
          >
            {labels.myResumes}
          </Link>
        )}
        {editing ? (
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => setEditing(false)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === "Escape") {
                event.currentTarget.blur();
              }
            }}
            aria-label={labels.documentNameAriaLabel}
            autoFocus
            className="t-body min-w-0 flex-1 truncate rounded bg-muted px-1 font-medium ring-3 ring-ring/50 outline-none sm:flex-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label={formatMessage(labels.renameAriaLabel, { name: name || labels.untitled })}
            className="group/rename flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 text-left outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-none"
          >
            <span className="t-body min-w-0 truncate font-medium">{name || labels.untitled}</span>
            <PencilIcon
              className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover/rename:opacity-100"
              aria-hidden="true"
            />
          </button>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <div className="flex items-center gap-1">
          <Link
            href={`${basePath}?tab=edit`}
            className={cn(
              "t-body rounded-md px-3 py-1.5 font-medium",
              activeTab === "edit"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {labels.edit}
          </Link>
          <Link
            href={`${basePath}?tab=customize`}
            className={cn(
              "t-body rounded-md px-3 py-1.5 font-medium",
              activeTab === "customize"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {labels.customize}
          </Link>
        </div>
        {activeTab === "edit" && (
          <>
            <div className="h-4 w-px bg-border" aria-hidden="true" />
            <Button type="button" variant="ghost" size="sm" onClick={onToggleAllCollapsed}>
              {allCollapsed ? labels.expandAll : labels.collapseAll}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              nativeButton={false}
              render={<Link href={coverLetterHref}>{labels.coverLetter}</Link>}
            />
          </>
        )}
      </div>
      <div className="flex flex-1" />
    </div>
  );
}
