import { LoadingSkeleton } from "@/components/ui/loading";

// Sized to match a typical auth form: title, `fields` label+input pairs
// (input height matches input.tsx/button.tsx's shared 38px), submit button.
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
