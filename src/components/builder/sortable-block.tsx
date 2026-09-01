"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ReactNode } from "react";

import { CollapsibleSection } from "@/components/builder/collapsible-section";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/lib/hooks/use-is-mobile";

export function SortableBlock({
  id,
  title,
  description,
  collapsed,
  onToggleCollapsed,
  actions,
  compact,
  children,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
  scrollAnchorId,
}: {
  id: string;
  title: string;
  description?: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  actions?: ReactNode;
  compact?: boolean;
  children: ReactNode;
  // MobileSectionNav's scroll target — set on the outer div below so the
  // section's header row (always rendered, regardless of collapsed state)
  // is something to scroll to. Optional: only builder-shell.tsx's
  // top-level sections need it (the ones MobileSectionNav lists);
  // entry-level SortableBlock usage inside each form doesn't.
  scrollAnchorId?: string;
  // Mobile-only alternative to the drag handle below — a press-and-drag
  // gesture is worse touch UX than a tap for simple reordering (native
  // apps almost never require drag for it), so entry lists that opt in
  // (Employment/Education/Custom sections — each passing its own
  // useFieldArray `move()`, the exact function links-form.tsx's own
  // always-buttons-no-drag rows already use) get real ↑/↓ buttons here
  // below `lg` instead. Desktop keeps the drag handle unconditionally —
  // both these props being omitted (e.g. builder-shell.tsx's own
  // top-level section reordering, a rare 4-5-item action) preserves the
  // exact previous behavior at every viewport.
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const isMobile = useIsMobile();
  const hasMoveButtons = isMobile && (onMoveUp !== undefined || onMoveDown !== undefined);

  return (
    <div
      ref={setNodeRef}
      id={scrollAnchorId}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? "opacity-50" : undefined}
    >
      <CollapsibleSection
        title={title}
        description={description}
        collapsed={collapsed}
        onToggleCollapsed={onToggleCollapsed}
        actions={actions}
        compact={compact}
        dragHandle={
          hasMoveButtons ? (
            <div className="flex items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={!canMoveUp}
                onClick={onMoveUp}
                aria-label="Move up"
              >
                ↑
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={!canMoveDown}
                onClick={onMoveDown}
                aria-label="Move down"
              >
                ↓
              </Button>
            </div>
          ) : (
            <button
              type="button"
              {...attributes}
              {...listeners}
              aria-label="Drag to reorder"
              className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing"
            >
              ⠿
            </button>
          )
        }
      >
        {children}
      </CollapsibleSection>
    </div>
  );
}
