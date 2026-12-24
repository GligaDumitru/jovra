"use client";

import { SparklesIcon } from "lucide-react";
import { useState } from "react";

import { AiFeedbackPanel } from "@/components/builder/ai-feedback-panel";
import { KeywordGapPanel } from "@/components/builder/keyword-gap-panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { cn } from "@/lib/utils";

type AiTool = "feedback" | "keywords";

const TOOLS: AiTool[] = ["feedback", "keywords"];

// Floating AI-tools trigger (2026-08-30, direct user feedback: "no need to
// take space from the preview pdf, when we can just have a float small
// icon button for all kind of AI magic tools... inside modals") — replaces
// the two panels that previously sat inline under the preview column with
// a single fixed-position button; both tools live behind it as tabs inside
// one modal.
export function AiToolsFab() {
  const t = useUiText("Builder.ai");
  const [open, setOpen] = useState(false);
  const [tool, setTool] = useState<AiTool>("feedback");

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("tools")}
        // icon-lg (44px), not icon (38px) overridden with a raw h-12/w-12
        // (48px) — that override silently bypassed the size-variant system
        // to land on a value that didn't match any real token. icon-lg
        // already exists for exactly this "big circular icon button" role;
        // see mobile-tab-bar.tsx's FAB for the matching other half of this
        // fix.
        size="icon-lg"
        // fixed to the viewport (unlike ResumePager, which floats within
        // the preview card) — env(safe-area-inset-bottom) here genuinely
        // keeps it clear of a phone's home-indicator gesture bar.
        className="fixed right-6 bottom-[max(1.5rem,calc(env(safe-area-inset-bottom)+1rem))] z-40 rounded-full shadow-lg"
      >
        <SparklesIcon aria-hidden="true" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("tools")}</DialogTitle>
          </DialogHeader>
          <div
            role="tablist"
            aria-label={t("tools")}
            className="flex gap-1 rounded-md bg-muted p-1"
          >
            {TOOLS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tool === id}
                onClick={() => setTool(id)}
                className={cn(
                  "t-body flex-1 cursor-pointer rounded-sm px-3 py-1.5 font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  tool === id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(id)}
              </button>
            ))}
          </div>
          {/* Both tools stay mounted while the dialog is open (only hidden,
              not unmounted) so switching tabs doesn't discard in-progress
              input like a pasted job description. */}
          <div role="tabpanel" hidden={tool !== "feedback"}>
            <AiFeedbackPanel />
          </div>
          <div role="tabpanel" hidden={tool !== "keywords"}>
            <KeywordGapPanel />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
