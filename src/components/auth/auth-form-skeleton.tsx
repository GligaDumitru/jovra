import { LoadingSkeleton } from "@/components/ui/loading";

// Sized to match AuthShell's centered 320px column + a typical form: a
// t-h2 title, then `fields` label+input pairs (label h-3.5, input/button
// h-[38px] per input.tsx/button.tsx's shared 38px height), then a submit
// button — replaces the old flat `h-40 w-full` fallback every auth page
// used, which didn't resemble any of the real forms.
export function AuthFormSkeleton({ fields }: { fields: number }) {
  return (
    <div className="flex w-full flex-col items-center gap-6">
      <LoadingSkeleton className="h-7 w-48" />
      <div className="flex w-full max-w-sm flex-col gap-4">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <LoadingSkeleton className="h-3.5 w-16" />
            <LoadingSkeleton className="h-[38px] w-full" />
          </div>
        ))}
        <LoadingSkeleton className="h-[38px] w-full" />
      </div>
    </div>
  );
}
