"use client";

import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

// Shared collapse mechanism for every top-level builder section (Template,
// Personal details, Links, and the reorderable Employment/Education/
// Skills/Custom-section blocks via SortableBlock, which composes this
// rather than owning collapse logic itself) — Epic 16b. Collapsing
// conditionally un-renders `children` rather than CSS-hiding them; every
// form already pushes committed values up on each change (useWatch/
// onValuesChange, not just on blur), so this doesn't lose in-progress
// typing — verified by a dedicated E2E test, not assumed.
export function CollapsibleSection({
  title,
  description,
  collapsed,
  onToggleCollapsed,
  dragHandle,
  actions,
  compact,
  children,
}: {
  title: string;
  description?: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  dragHandle?: ReactNode;
  // Trailing controls (e.g. a Remove button) that must stay reachable even
  // while collapsed — kept as a sibling of the toggle button, not nested
  // inside it, since a <button> inside a <button> is invalid HTML.
  actions?: ReactNode;
  // Entry-level reuse (Epic 17b: Employment/Education/Custom-section items,
  // one level down from top-level sections) wants a smaller heading than a
  // page section's — same mechanism, different visual weight.
  compact?: boolean;
  children: ReactNode;
}) {
  // Fragment root, deliberately not a wrapping <div>: SortableBlock (which
  // composes this) relies on its own outer div being the direct parent of
  // the header row for its drag-affordance DOM structure/E2E locators — an
  // extra nesting level here would silently break that without changing
  // anything visible. The description paragraph below is a sibling of the
  // header row, not a shared wrapper around it, for exactly the same
  // reason: wrapping both in a new parent div would insert an extra level
  // between dragHandle and SortableBlock's own root, breaking its
  // `dragHandle.locator("../..")` E2E locator — confirmed the hard way once
  // already when adding it (see git history / project memory).
  return (
    <>
      <div className={cn("flex items-center gap-2", compact ? "mb-3" : "mb-6")}>
        {dragHandle}
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          className="flex flex-1 items-center justify-between gap-2 rounded p-1 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <h2
            className={cn(
              "font-semibold tracking-tight",
              compact ? "t-body text-muted-foreground" : "text-xl",
            )}
          >
            {title}
          </h2>
          <ChevronDownIcon
            className={cn(
              "size-5 text-muted-foreground transition-transform",
              collapsed && "-rotate-90",
            )}
            aria-hidden="true"
          />
        </button>
        {actions}
      </div>
      {/* Static help copy (Epic 17a) — only shown while expanded, alongside
      the form it's actually helping with. Showing it unconditionally
      (the original behavior) meant a collapsed section still took up a
      full paragraph of vertical space for content nobody could act on —
      the section title alone already says what a collapsed section is. */}
      {!collapsed && (
        <>
          {description && (
            <p className={cn("t-body text-muted-foreground", compact ? "mb-3" : "mb-6")}>
              {description}
            </p>
          )}
          {children}
        </>
      )}
    </>
  );
}
