import Link from "next/link";
import * as React from "react";

import { cn } from "@/lib/utils";

// Brand identity rollout (Epic 4, wired PR TBD via header-nav-link.tsx) —
// built on next/link, not a plain <a>, since every real usage site is
// internal app navigation and this app uses next/link for that
// everywhere else. `active` is still the caller's decision (this stays
// framework-agnostic about *how* active is computed — usePathname,
// section-scroll tracking, whatever — just not about which element it
// navigates with). Radius 8, 9/11 padding, 12.5px text. Active: --muted
// fill + weight 600.
function NavItem({
  className,
  active = false,
  ...props
}: React.ComponentProps<typeof Link> & { active?: boolean }) {
  return (
    <Link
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
