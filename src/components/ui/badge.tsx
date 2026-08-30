import * as React from "react";

import { cn } from "@/lib/utils";

// Brand identity rollout (Epic 4) — new primitive, no usage sites yet (real
// wiring, e.g. a match-score badge, is screen work for a later epic).
// Radius 5, 4/9 padding, mono 10px at 0.08em tracking. "success"/"draft"
// match the spec's own two named variants exactly (draft reuses the
// existing --accent/--accent-foreground tokens, already dark-mode-aware);
// "neutral" is this component's own reasonable default for anything the
// spec didn't name a variant for, built from --muted the same way every
// other neutral surface in this app already is.
const BADGE_VARIANTS = {
  neutral: "bg-muted text-muted-foreground",
  success: "bg-[#e4eee7] text-[#2f6142] dark:bg-[#1e2e23] dark:text-[#7fb393]",
  draft: "bg-accent text-accent-foreground",
} as const;

function Badge({
  className,
  variant = "neutral",
  ...props
}: React.ComponentProps<"span"> & { variant?: keyof typeof BADGE_VARIANTS }) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex items-center rounded-[5px] px-[9px] py-1 font-mono text-[10px] font-medium tracking-[0.08em] uppercase",
        BADGE_VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}

export { Badge };
