"use client";

import { Button as ButtonPrimitive } from "@base-ui/react/button";

import { cn } from "@/lib/utils";

// Brand identity rollout (docs/restyle-backlog.md, Epic 4) — one of the six
// new component primitives, first shipped with zero usage sites: wiring it
// into e.g. the skills list is real screen work (Epic 6, the resume
// builder restyle), out of scope for this foundation PR. Pill, 5/11
// padding, 11.5px/500 text per the spec. Default: --card bg + border.
// Selected: inverts to --foreground bg. "add" variant: dashed border, for
// a "+ add" affordance — not selectable itself.
function Chip({
  className,
  selected = false,
  variant = "default",
  ...props
}: ButtonPrimitive.Props & { selected?: boolean; variant?: "default" | "add" }) {
  return (
    <ButtonPrimitive
      data-slot="chip"
      data-selected={selected ? "" : undefined}
      className={cn(
        "t-caption inline-flex cursor-pointer items-center gap-1 rounded-full border px-[11px] py-[5px] font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:shadow-[0_0_0_2px_var(--background),0_0_0_5px_var(--ring)] disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        variant === "add"
          ? "border-dashed border-border bg-transparent text-muted-foreground hover:border-[#c9c7c1] hover:text-foreground dark:hover:border-[#45423d]"
          : "border-border bg-card text-foreground hover:border-[#c9c7c1] dark:hover:border-[#45423d]",
        selected && variant !== "add" && "border-transparent bg-foreground text-background",
        className,
      )}
      {...props}
    />
  );
}

export { Chip };
