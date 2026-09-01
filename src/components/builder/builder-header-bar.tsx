"use client";

import { EllipsisIcon, PencilIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { saveResumeNameAction } from "@/app/actions/resume";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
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
  const tabParam = searchParams.get("tab");
  // "preview" is a real third state, not just a mobile CSS trick — below
  // `lg`, builder-shell.tsx shows only one column at a time, and this is
  // how a mobile user switches from editing to seeing the live preview.
  // At `lg`+ both columns already show side by side, so the Preview link
  // itself is `lg:hidden` below — a desktop viewer can't reach this state
  // through the UI, though a deep link or a resize-from-mobile could still
  // land here, which builder-shell.tsx's own column-visibility classes
  // handle gracefully (treated the same as "edit" at `lg`+).
  const activeTab =
    tabParam === "customize" ? "customize" : tabParam === "preview" ? "preview" : "edit";
  // Mobile overflow sheet (Expand/Collapse-all + Cover letter) — below
  // `lg`, this row genuinely doesn't fit "My resumes" + name + 3 tabs +
  // these two secondary actions inline (confirmed directly: the name's
  // rename-pencil icon and the Preview tab visually overlapped at a real
  // Pixel-7-width viewport once the third tab was added, an
  // opacity:0-but-still-hit-testable element intercepting clicks meant for
  // a sibling — not a hypothetical, a reproduced click-interception bug).
  // Moving these two lower-frequency actions behind a "···" trigger below
  // `lg` removes enough shrink-0 width from the row to fit; desktop's
  // inline row is untouched (`hidden lg:flex` below).
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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
            {/* Hover doesn't exist on touch — dimly visible by default
            below `lg` so mobile has some rename affordance at all;
            desktop keeps the original hover-only reveal unchanged. */}
            <PencilIcon
              className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover/rename:opacity-100 max-lg:opacity-60"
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
          {/* Mobile-only third tab — see the activeTab comment above for
          why `lg`+ never needs this: both columns already show together
          there. */}
          <Link
            href={`${basePath}?tab=preview`}
            className={cn(
              "t-body rounded-md px-3 py-1.5 font-medium lg:hidden",
              activeTab === "preview"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {labels.preview}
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
            {/* Desktop: inline, exactly as before. Mobile: the same two
            actions move into the overflow sheet below instead. */}
            <div className="hidden items-center gap-2 lg:flex">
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
            </div>
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="More actions"
                    className="lg:hidden"
                  >
                    <EllipsisIcon aria-hidden="true" />
                  </Button>
                }
              />
              <SheetContent>
                <SheetTitle>More actions</SheetTitle>
                <Button
                  type="button"
                  variant="ghost"
                  className="justify-start"
                  onClick={() => {
                    onToggleAllCollapsed();
                    setMobileMenuOpen(false);
                  }}
                >
                  {allCollapsed ? labels.expandAll : labels.collapseAll}
                </Button>
                <Button
                  variant="ghost"
                  className="justify-start"
                  nativeButton={false}
                  onClick={() => setMobileMenuOpen(false)}
                  render={<Link href={coverLetterHref}>{labels.coverLetter}</Link>}
                />
              </SheetContent>
            </Sheet>
          </>
        )}
      </div>
      <div className="flex flex-1" />
    </div>
  );
}
