import type { ReactNode } from "react";

import { JovraMark } from "@/components/brand/jovra-mark";

// Brand identity rollout (docs/restyle-backlog.md, Epic 6) — auth screens
// are always Ink, centred 320px column, regardless of the site's own
// light/dark theme toggle. The `dark` class on the outer wrapper is what
// forces this: every token utility a descendant uses (bg-background,
// text-muted-foreground, border-border, ...) resolves against this
// project's own `@custom-variant dark (&:is(.dark *))` mechanism, so
// nesting one extra `.dark`-classed ancestor here reuses the exact same
// system next-themes already drives — no hardcoded hex duplicated from
// globals.css, and it can't drift from the real dark palette. SiteHeader
// is hidden for these routes separately, in site-header-gate.tsx.
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="dark flex flex-1 flex-col">
      <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-background px-6 py-12 text-foreground">
        <div className="flex w-full max-w-[320px] flex-col items-center gap-6 text-center">
          <JovraMark size={28} />
          {children}
        </div>
      </main>
    </div>
  );
}
