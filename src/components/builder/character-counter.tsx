"use client";

import { useUiText } from "@/lib/i18n/ui-text-context";

// Advisory, never blocking — see SOFT_TEXT_LIMIT's comment in
// validations/resume.ts. Purely a courtesy readout; going over `max` never
// prevents autosave, it just nudges with a color change.
export function CharacterCounter({ value, max }: { value: string; max: number }) {
  const t = useUiText("Builder.form");
  const over = value.length > max;
  return (
    <p
      className={
        over
          ? "t-caption text-amber-600 tabular-nums dark:text-amber-500"
          : "t-caption text-muted-foreground tabular-nums"
      }
    >
      {t("characters", { count: value.length, max })}
    </p>
  );
}
