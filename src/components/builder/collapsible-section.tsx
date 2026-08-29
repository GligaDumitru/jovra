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
  collapsed,
  onToggleCollapsed,
  dragHandle,
  children,
}: {
  title: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  dragHandle?: ReactNode;
  children: ReactNode;
}) {
  // Fragment root, deliberately not a wrapping <div>: SortableBlock (which
  // composes this) relies on its own outer div being the direct parent of
  // the header row for its drag-affordance DOM structure/E2E locators — an
  // extra nesting level here would silently break that without changing
  // anything visible.
  return (
    <>
      <div className="mb-6 flex items-center gap-2">
        {dragHandle}
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          className="flex flex-1 items-center justify-between gap-2 rounded p-1 text-left hover:bg-muted"
        >
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          <ChevronDownIcon
            className={cn(
              "size-5 text-muted-foreground transition-transform",
              collapsed && "-rotate-90",
            )}
            aria-hidden="true"
          />
        </button>
      </div>
      {!collapsed && children}
    </>
  );
}
