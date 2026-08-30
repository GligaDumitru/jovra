"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { NavItem } from "@/components/ui/nav-item";

// Resume Builder restyle (docs/restyle-backlog.md, Epic 4's NavItem
// primitive) — NavItem itself is deliberately framework-agnostic (no
// usePathname baked in, per its own comment), so the caller decides
// "active." This is that caller: a small client wrapper, not SiteHeader
// itself, so the rest of the header stays a plain Server Component.
export function HeaderNavLink({ href, children }: { href: string; children: ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <NavItem href={href} active={active}>
      {children}
    </NavItem>
  );
}
