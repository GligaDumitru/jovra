import { cn } from "@/lib/utils";

// Brand identity rollout (Epic 4) — new primitive, no usage sites yet.
// SiteHeader's own Suspense fallback today is a plain unstyled sized div
// (`<div className="h-8 w-32" />`), not this component — swapping it in is
// real screen work left for a later epic. Three-bar `jrise` rise animation
// (keyframe defined in globals.css) at the spec's exact stagger.
function LoadingBars({ className }: { className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={cn("flex items-end gap-1", className)}>
      {[0, 0.18, 0.36].map((delay) => (
        <span
          key={delay}
          className="h-4 w-1.5 rounded-full bg-primary"
          style={{ animation: "jrise 1.4s ease-in-out infinite", animationDelay: `${delay}s` }}
        />
      ))}
    </div>
  );
}

// Skeleton blocks — --muted fill, 7-9px height, radius 3, per the spec.
function LoadingSkeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("block h-2 rounded-[3px] bg-muted", className)} />;
}

export { LoadingBars, LoadingSkeleton };
