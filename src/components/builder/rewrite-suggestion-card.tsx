"use client";

import { Button } from "@/components/ui/button";
import { useUiText } from "@/lib/i18n/ui-text-context";

// Resume Builder restyle (docs/restyle-backlog.md, Epic 6) — the spec's
// suggestion card for the AI-rewrite flow: --accent surface, radius 10,
// mono label in --accent-foreground, the rewritten text, Accept (primary
// sm) + Reword (outline sm). Previously "Rewrite with AI" replaced the
// description outright with no review step; this makes the AI output a
// proposal the user explicitly accepts or asks to try again, matching the
// design's idle -> generating -> suggested -> accepted/rejected state
// machine (README.md's "State management" note).
export function RewriteSuggestionCard({
  text,
  onAccept,
  onReword,
  generating,
}: {
  text: string;
  onAccept: () => void;
  onReword: () => void;
  generating: boolean;
}) {
  const t = useUiText("Builder.ai");
  return (
    <div
      aria-live="polite"
      className="flex flex-col gap-2 rounded-lg bg-accent p-3 text-accent-foreground"
    >
      <p className="t-label text-accent-foreground">{t("suggestion")}</p>
      <p className="t-body leading-[1.55]">{text}</p>
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={onAccept} disabled={generating}>
          {t("accept")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onReword} disabled={generating}>
          {generating ? t("rewording") : t("reword")}
        </Button>
      </div>
    </div>
  );
}
