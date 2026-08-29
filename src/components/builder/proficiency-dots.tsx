"use client";

import { cn } from "@/lib/utils";
import { PROFICIENCY_LEVEL_MAX, PROFICIENCY_LEVEL_MIN } from "@/lib/validations/resume";

const LEVELS = Array.from(
  { length: PROFICIENCY_LEVEL_MAX - PROFICIENCY_LEVEL_MIN + 1 },
  (_, index) => PROFICIENCY_LEVEL_MIN + index,
);

// Shared by SkillsForm and LanguagesForm (Epic 14) — a real, optional
// per-entry proficiency level, only ever visible as a bar in the
// Essential template's own CSS; every other template keeps rendering
// skills/languages exactly as it always has. Clicking the already-active
// dot clears the level back to null rather than re-setting it, so
// there's always a way back to "no rating" without a separate control.
export function ProficiencyDots({
  level,
  onChange,
}: {
  level: number | null | undefined;
  onChange: (level: number | null) => void;
}) {
  return (
    <span className="inline-flex items-center gap-0.5" role="group" aria-label="Proficiency level">
      {LEVELS.map((dotLevel) => (
        <button
          key={dotLevel}
          type="button"
          aria-label={`Set proficiency to ${dotLevel} of ${PROFICIENCY_LEVEL_MAX}`}
          aria-pressed={level != null && dotLevel <= level}
          onClick={() => onChange(level === dotLevel ? null : dotLevel)}
          className={cn(
            "size-1.5 rounded-full transition-colors",
            level != null && dotLevel <= level
              ? "bg-foreground"
              : "bg-border hover:bg-muted-foreground",
          )}
        />
      ))}
    </span>
  );
}
