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
  // MobileSectionNav's scroll target, set on the outer div below. Only
  // builder-shell.tsx's top-level sections need it.
  scrollAnchorId?: string;
  // Mobile-only alternative to the drag handle — a press-and-drag gesture
  // is worse touch UX than a tap. Entry lists that pass these get real ↑/↓
  // buttons below `lg`; desktop keeps the drag handle unconditionally, and
  // omitting both props (e.g. top-level section reordering) preserves the
  // previous behavior at every viewport.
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
