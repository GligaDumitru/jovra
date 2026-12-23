"use client";

import type { ReactNode } from "react";

import { useHydrated } from "@/lib/hooks/use-hydrated";
import { cn } from "@/lib/utils";

// Locks the builder until React has hydrated it (spec 0012, AC-6): the
// inputs already show their saved values, but a click or keystroke before
// startup would be lost, so the fieldset stays disabled until then. The
// hook lives here, not in the shell, so the flip re-renders only this
// fieldset; its children are the same elements and memoised forms skip.
// `className` only adds layout (the column's flex gap) to the reset.
export function ReadyFieldset({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const ready = useHydrated();
  return (
    <fieldset
      className={cn("m-0 min-w-0 border-0 p-0", className)}
      disabled={!ready}
      aria-busy={!ready}
      data-builder-ready={ready ? "" : undefined}
    >
      {children}
    </fieldset>
  );
}
