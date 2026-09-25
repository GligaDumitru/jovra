"use client";

import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

// Shared collapse mechanism for every top-level builder section, composed
// by SortableBlock for the reorderable ones. Collapsing conditionally
// un-renders `children` rather than CSS-hiding them; every form already
// pushes committed values up on each change, so this doesn't lose
// in-progress typing.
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
  // Kept as a sibling of the toggle button, not nested inside it, since a
  // <button> inside a <button> is invalid HTML.
  actions?: ReactNode;
  // Entry-level reuse wants a smaller heading than a page section's — same
  // mechanism, different visual weight.
  compact?: boolean;
  children: ReactNode;
}) {
  // Fragment root, not a wrapping <div>: SortableBlock relies on its own
  // outer div being the direct parent of the header row for its drag
  // handle's E2E locator (`dragHandle.locator("../..")`) — an extra
  // nesting level here would silently break that.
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
      {/* Only shown while expanded — otherwise a collapsed section still
      took up a full paragraph of space for content nobody could act on. */}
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
