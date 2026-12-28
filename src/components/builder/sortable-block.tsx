"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ReactNode } from "react";

import { CollapsibleSection } from "@/components/builder/collapsible-section";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/lib/hooks/use-is-mobile";
import { useUiText } from "@/lib/i18n/ui-text-context";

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
  moveUpLabel,
  moveDownLabel,
  scrollAnchorId,
  banner,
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
  // Sits above the header, so it also shows while the block is collapsed.
  banner?: ReactNode;
  // Mobile-only alternative to the drag handle — a press-and-drag gesture
  // is worse touch UX than a tap. Callers that pass these get real ↑/↓
  // buttons below `lg`; desktop keeps the drag handle unconditionally, and
  // omitting both props preserves drag-only behavior at every viewport.
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  // Overridable so a top-level section (builder-shell.tsx) and the entries
  // nested inside it (employment-form.tsx etc.) never share the exact same
  // accessible name — both render "Move up"/"Move down" buttons in the same
  // DOM subtree once a section is expanded, and a plain query for either
  // label would otherwise match both levels ambiguously.
  moveUpLabel?: string;
  moveDownLabel?: string;
}) {
  const t = useUiText("Builder.form");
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
      {banner}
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
                aria-label={moveUpLabel ?? t("moveUp")}
              >
                ↑
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={!canMoveDown}
                onClick={onMoveDown}
                aria-label={moveDownLabel ?? t("moveDown")}
              >
                ↓
              </Button>
            </div>
          ) : (
            <button
              type="button"
              {...attributes}
              {...listeners}
              aria-label={t("dragToReorder")}
              className="cursor-grab touch-none rounded p-1 text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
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
