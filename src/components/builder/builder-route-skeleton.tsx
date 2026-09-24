import { LoadingSkeleton } from "@/components/ui/loading";

// Shared Suspense fallback for all four /builder* routes (resume + cover
// letter, with/without an explicit [resumeId]) — replaces the old two
// equal `h-96` animate-pulse boxes (which didn't resemble either column)
// with a form-column shaped like BuilderHeaderBar + stacked
// CollapsibleSection cards, and a preview-column shaped like one A4 page,
// matching the real BuilderShell/CoverLetterShell layout underneath.
export function BuilderRouteSkeleton() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex h-14 items-center gap-3 border-b px-6">
        <LoadingSkeleton className="h-4 w-32" />
        <div className="ml-auto flex items-center gap-2">
          <LoadingSkeleton className="h-7 w-16 rounded-full" />
          <LoadingSkeleton className="h-7 w-20 rounded-full" />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-8 px-6 py-8 lg:flex-row lg:gap-12">
        <div className="flex flex-1 flex-col gap-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex flex-col gap-3 rounded-lg border p-4">
              <LoadingSkeleton className="h-4 w-28" />
              <LoadingSkeleton className="h-2.5 w-full" />
              <LoadingSkeleton className="h-2.5 w-5/6" />
            </div>
          ))}
        </div>
        <LoadingSkeleton className="aspect-[210/297] w-full flex-1 rounded-md" />
      </div>
    </div>
  );
}
