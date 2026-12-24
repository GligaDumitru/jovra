"use client";

import { Button } from "@/components/ui/button";
import { useUiText } from "@/lib/i18n/ui-text-context";

// Floating pill control, rendered as an absolutely positioned sibling over
// the ResumePreview it wraps, not inside it. Not used by PDF export or the
// template-picker thumbnails — both keep the plain vertical flow.
export function ResumePager({
  page,
  totalPages,
  onNavigate,
}: {
  page: number;
  totalPages: number;
  onNavigate: (page: number) => void;
}) {
  const t = useUiText("Builder.pager");
  if (totalPages <= 1) {
    return null;
  }

  return (
    // Bottom offset includes safe-area-inset-bottom so the pill clears a
    // phone's home-indicator gesture bar on the chrome-less share page; a
    // no-op (resolves to 0) everywhere else.
    <div className="pointer-events-none absolute inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] flex justify-center">
      <div className="t-body pointer-events-auto flex items-center gap-2 rounded-full bg-zinc-900/90 px-3 py-1 text-white shadow-lg">
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-white hover:bg-white/10 hover:text-white"
          disabled={page === 0}
          onClick={() => onNavigate(page - 1)}
          aria-label={t("previous")}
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
          aria-label={t("next")}
        >
          ›
        </Button>
      </div>
    </div>
  );
}
