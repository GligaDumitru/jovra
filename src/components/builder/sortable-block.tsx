"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ReactNode } from "react";

import { CollapsibleSection } from "@/components/builder/collapsible-section";

export function SortableBlock({
  id,
  title,
  description,
  collapsed,
  onToggleCollapsed,
  actions,
  compact,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  actions?: ReactNode;
  compact?: boolean;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });

  return (
    <div
      ref={setNodeRef}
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
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label="Drag to reorder"
            className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing"
          >
            ⠿
          </button>
        }
      >
        {children}
      </CollapsibleSection>
    </div>
  );
}
