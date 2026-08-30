import * as React from "react";

import { cn } from "@/lib/utils";

// Brand identity rollout (Epic 4) — new primitive, no usage sites yet.
// SiteHeader's own links today are plain <Link> with only a hover color
// change; migrating it to NavItem is real screen work (deciding what
// "active" means for a top nav with no persistent sidebar route context)
// left for a later epic, not bundled into this foundation PR. Deliberately
// framework-agnostic (no next/navigation usePathname baked in, matching
// every other primitive in this directory) — the caller decides `active`.
// Radius 8, 9/11 padding, 12.5px text. Active: --muted fill + weight 600.
function NavItem({
  className,
  active = false,
  ...props
}: React.ComponentProps<"a"> & { active?: boolean }) {
  return (
    <a
      data-slot="nav-item"
      data-active={active ? "" : undefined}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[8px] px-[11px] py-[9px] text-[12.5px] font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:shadow-[0_0_0_2px_var(--background),0_0_0_5px_var(--ring)]",
        active && "bg-muted font-semibold text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export { NavItem };
