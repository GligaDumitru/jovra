"use client";

import { EllipsisIcon, LayoutGridIcon, PencilIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { saveResumeNameAction } from "@/app/actions/resume";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { formatMessage } from "@/lib/i18n/format";
import { useUiText } from "@/lib/i18n/ui-text-context";
import type { BuilderLabels } from "@/lib/resume/builder-labels";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useAutosave } from "@/lib/resume/use-autosave";
import { cn } from "@/lib/utils";

// Second header row, specific to /builder — the global SiteHeader stays
// above it unchanged. h-14 is explicit (not auto-from-padding), same as
// SiteHeader's h-16: builder-shell.tsx's independent-scroll height math
// needs a known constant to subtract, not a value that could drift.
// py-3 (not the visually tighter py-1.5 an all desktop design would reach
// for): a real tap target on mobile, 12px top and bottom plus t-body's 20px
// line height hits the 44px WCAG 2.5.5 / iOS HIG minimum exactly. Below `sm`
// the tabs share the full second row and drop to 12px text so the longest
// labels (ro) fit at 320px; py-3.5 keeps them at 44px.
function tabClass(active: boolean) {
  return cn(
    "t-body rounded-md px-3 py-3 font-medium max-sm:flex-auto max-sm:px-2 max-sm:py-3.5 max-sm:text-center max-sm:text-xs",
    active ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
  );
}

export function BuilderHeaderBar({
  labels,
  initialName,
  allCollapsed,
  onToggleAllCollapsed,
}: {
  labels: BuilderLabels;
  initialName: string;
  // Owned by BuilderShell (one toggle needs to see every section at once),
  // passed down so the trigger can live centered in this navbar.
  allCollapsed: boolean;
  onToggleAllCollapsed: () => void;
}) {
  const t = useUiText("Builder.header");
  const [name, setName] = useState(initialName);
  // Reads as plain text by default — a click (or the pencil affordance)
  // switches it into an editable input, rather than always looking like
  // a form field.
  const [editing, setEditing] = useState(false);
  const resumeId = useResumeId();
  useAutosave(name, (value) => saveResumeNameAction(value, resumeId));

  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  // "preview" is a real third state, not just a mobile trick — below `lg`,
  // builder-shell.tsx shows only one column at a time, and this is how a
  // mobile user switches from editing to the live preview. The Preview
  // link itself is `lg:hidden`, since both columns already show at `lg`+.
  const activeTab =
    tabParam === "customize" ? "customize" : tabParam === "preview" ? "preview" : "edit";
  // Below `lg` this row doesn't fit "My resumes" + name + 3 tabs + these
  // two secondary actions inline — moving them behind a "···" trigger
  // frees enough width; desktop's inline row is untouched.
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // The anon-draft /builder route has no id in the URL; the signed-in
  // route needs it on every tab link so switching tabs doesn't lose which
  // document you're on.
  const basePath = resumeId ? `/builder/${resumeId}` : "/builder";
  const coverLetterHref = `${basePath}/cover-letter`;

  return (
    // Equal flex-1 on both outer sections keeps the center tab group
    // visually centered regardless of how wide the left/right sections are.
    //
    // Below `sm` the tabs do not fit beside the name (ro needs 367px at
    // 320px wide), so the row wraps in two (spec 0012, AC-8): the right
    // section turns into `contents`, its More button joins the first row
    // and the tabs take the full second row. The fixed h-14 only matters at
    // `lg`, where builder-shell.tsx subtracts it.
    <div className="flex flex-wrap items-center gap-x-4 border-b px-4 sm:h-14 sm:flex-nowrap sm:px-6">
      <div className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
        {resumeId && (
          // Below `sm` the label shrinks to an icon with a 44px tap target;
          // the aria-label keeps the same accessible name at every width.
          <Link
            href="/dashboard"
            aria-label={labels.myResumes}
            className="t-body -ml-3 flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground sm:ml-0 sm:size-auto sm:justify-start"
          >
            <LayoutGridIcon aria-hidden className="size-5 sm:hidden" />
            <span className="hidden sm:inline">{labels.myResumes}</span>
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
            below `lg` so mobile has some rename affordance at all. */}
            <PencilIcon
              className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover/rename:opacity-100 max-lg:opacity-60"
              aria-hidden="true"
            />
          </button>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2 max-sm:contents">
        <div className="flex items-center gap-1 max-sm:order-last max-sm:basis-full">
          <Link href={`${basePath}?tab=edit`} className={tabClass(activeTab === "edit")}>
            {labels.edit}
          </Link>
          {/* Mobile-only third tab — `lg`+ never needs this since both
          columns already show together. */}
          <Link
            href={`${basePath}?tab=preview`}
            className={cn(tabClass(activeTab === "preview"), "lg:hidden")}
          >
            {labels.preview}
          </Link>
          <Link href={`${basePath}?tab=customize`} className={tabClass(activeTab === "customize")}>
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
                    aria-label={t("moreActions")}
                    className="lg:hidden"
                  >
                    <EllipsisIcon aria-hidden="true" />
                  </Button>
                }
              />
              <SheetContent>
                <SheetTitle>{t("moreActions")}</SheetTitle>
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
      <div className="flex flex-1 max-sm:hidden" />
    </div>
  );
}
