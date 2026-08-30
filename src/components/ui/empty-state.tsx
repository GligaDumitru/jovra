import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

// Brand identity rollout (Epic 4) — new primitive, no usage sites yet.
// The closest existing candidate (a genuinely-empty builder section) isn't
// restyled to use this yet — that's screen work for the resume-builder
// restyle epic, not this foundation PR. Three ascending dashed page
// outlines at 35% opacity (light) / 50% (dark) per the spec, dashed
// --border container, one headline + one action slot.
function EmptyState({
  headline,
  description,
  action,
  className,
}: {
  headline: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center gap-4 rounded-[14px] border border-dashed border-border px-6 py-10 text-center",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="flex items-end gap-1.5 text-border opacity-35 dark:opacity-50"
      >
        <span className="h-8 w-6 rounded-[3px] border border-dashed border-current" />
        <span className="h-11 w-6 rounded-[3px] border border-dashed border-current" />
        <span className="h-14 w-6 rounded-[3px] border border-dashed border-current" />
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-[12.5px] font-semibold text-foreground">{headline}</p>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export { EmptyState };
