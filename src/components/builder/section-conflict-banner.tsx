"use client";

import { TriangleAlertIcon } from "lucide-react";
import { useEffect, useId, useRef } from "react";

import { Button } from "@/components/ui/button";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { cn } from "@/lib/utils";

export type SectionConflictControls = {
  conflict: unknown;
  changedAgain: boolean;
  resolving: boolean;
  loadNewer: () => void;
  keepMine: () => Promise<void>;
};

// Shown on a section whose save was refused, until the person picks a
// version (spec 0014, AC-3). It is not a live region: ConflictAnnouncer
// speaks for it, also when it is out of view.
//
// The wrapper always renders. Answering removes the button that had focus,
// so focus moves to the wrapper, not to the top of the page.
export function SectionConflictBanner({
  controls,
  className,
}: {
  controls: SectionConflictControls;
  // Space around the banner, only while it shows.
  className?: string;
}) {
  const t = useUiText("Builder.conflict");
  const titleId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const answeredRef = useRef(false);
  const open = Boolean(controls.conflict);

  useEffect(() => {
    if (!open && answeredRef.current) {
      wrapperRef.current?.focus({ preventScroll: true });
    }
    answeredRef.current = false;
  }, [open]);

  return (
    <div ref={wrapperRef} tabIndex={-1} className="outline-none">
      {open && (
        <div
          role="group"
          aria-labelledby={titleId}
          className={cn("flex gap-3 rounded-lg border border-border bg-muted p-4", className)}
        >
          <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="flex flex-col gap-1">
              <p id={titleId} className="t-body font-medium">
                {t("bannerTitle")}
              </p>
              <p className="t-body text-muted-foreground">
                {controls.changedAgain ? t("bannerChangedAgain") : t("bannerDescription")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={controls.resolving}
                focusableWhenDisabled
                onClick={() => {
                  answeredRef.current = true;
                  controls.loadNewer();
                }}
              >
                {t("loadNewer")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={controls.resolving}
                focusableWhenDisabled
                onClick={() => {
                  answeredRef.current = true;
                  void controls.keepMine();
                }}
              >
                {t("keepMine")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
