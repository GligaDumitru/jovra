"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ReactNode } from "react";

import { CollapsibleSection } from "@/components/builder/collapsible-section";

export function SortableBlock({
  id,
  title,
  collapsed,
  onToggleCollapsed,
  children,
}: {
  id: string;
  title: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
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
        collapsed={collapsed}
        onToggleCollapsed={onToggleCollapsed}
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
