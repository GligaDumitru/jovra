import type { ReactNode } from "react";

import { JovraMark } from "@/components/brand/jovra-mark";

// Centred 320px column, same JovraMark-topped layout as before — now
// follows the site's own light/dark theme (next-themes) instead of being
// pinned to Ink. SiteHeader renders above this on every route, including
// auth pages, per layout.tsx.
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-background px-6 py-12 text-foreground">
      <div className="flex w-full max-w-[320px] flex-col items-center gap-6 text-center">
        <JovraMark size={28} />
        {children}
      </div>
    </main>
  );
}
