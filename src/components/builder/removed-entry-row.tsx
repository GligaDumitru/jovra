"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useUiText } from "@/lib/i18n/ui-text-context";

// The undo row a removed entry shows during its undo window (spec 0012,
// AC-2). `card` is the entry card lists (employment, education, links),
// `card-sm` the custom section editor's smaller card, `chip` the dashed row
// of the chip lists (skills, languages).
export function RemovedEntryRow({
  label,
  onUndo,
  variant = "card",
}: {
  label: string;
  onUndo: () => void;
  variant?: "card" | "card-sm" | "chip";
}) {
  const t = useUiText("Builder.form");
  if (variant === "chip") {
    return (
      <div className="t-body flex items-center gap-2 rounded-md border border-dashed border-border px-3 py-2 text-muted-foreground">
        {label}
        <button
          type="button"
          onClick={onUndo}
          className="cursor-pointer rounded font-medium text-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {t("undo")}
        </button>
      </div>
    );
  }

  const small = variant === "card-sm";
  return (
    <Card size={small ? "sm" : "default"}>
      <CardContent className="flex flex-row items-center justify-between">
        <span
          className={small ? "t-caption text-muted-foreground" : "t-body text-muted-foreground"}
        >
          {label}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={onUndo}>
          {t("undo")}
        </Button>
      </CardContent>
    </Card>
  );
}
