"use client";

import type { CSSProperties } from "react";

import { useAppText } from "@/lib/i18n/app-text";
import { cn } from "@/lib/utils";

// Brand identity rollout (Epic 4) — wired PR #63 as HeaderAuthSection's
// Suspense fallback in site-header.tsx. Three-bar `jrise` rise animation
// at the spec's exact stagger: the actual `animation` property lives on
// the `.jrise-bar` class in globals.css (not inline) specifically so its
// `@media (prefers-reduced-motion: reduce)` rule can override it — an
// inline style's specificity always beats an external stylesheet rule,
// media query or not. `--jrise-delay` is the one per-bar value that still
// needs to vary, so it's the only thing set inline.
function LoadingBars({ className }: { className?: string }) {
  const t = useAppText("Common");
  return (
    <div role="status" aria-label={t("loading")} className={cn("flex items-end gap-1", className)}>
      {[0, 0.18, 0.36].map((delay) => (
        <span
          key={delay}
          className="jrise-bar h-4 w-1.5 rounded-full bg-primary"
          style={{ "--jrise-delay": `${delay}s` } as CSSProperties}
        />
      ))}
    </div>
  );
}

// Skeleton blocks — --muted fill, 7-9px height, radius 3, per the spec.
function LoadingSkeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("block h-2 rounded-2xs bg-muted", className)} />;
}

export { LoadingBars, LoadingSkeleton };
