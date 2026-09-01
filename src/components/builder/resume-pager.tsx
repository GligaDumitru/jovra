"use client";

import { Button } from "@/components/ui/button";

// The floating dark pill control from the reference screenshots
// (design-reference/resume-io-essential/), fixed at the bottom of the
// resume sheet — rendered as an absolutely positioned sibling over the
// ResumePreview it wraps (see builder-shell.tsx and the public share
// page's shared-resume-viewer.tsx), not inside ResumePreview itself.
// Not used by PDF export or the template-picker thumbnails — both keep
// rendering the plain vertical flow, per ResumePreview's own `paginated`
// prop comment.
export function ResumePager({
  page,
  totalPages,
  onNavigate,
}: {
  page: number;
  totalPages: number;
  onNavigate: (page: number) => void;
}) {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
      <div className="t-body pointer-events-auto flex items-center gap-2 rounded-full bg-zinc-900/90 px-3 py-1 text-white shadow-lg">
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-white hover:bg-white/10 hover:text-white"
          disabled={page === 0}
          onClick={() => onNavigate(page - 1)}
          aria-label="Previous page"
        >
          ‹
        </Button>
        <span className="tabular-nums">
          {page + 1} / {totalPages}
        </span>
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-white hover:bg-white/10 hover:text-white"
          disabled={page === totalPages - 1}
          onClick={() => onNavigate(page + 1)}
          aria-label="Next page"
        >
          ›
        </Button>
      </div>
    </div>
  );
}
