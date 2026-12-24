"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { PROFICIENCY_LEVEL_MAX, PROFICIENCY_LEVEL_MIN } from "@/lib/validations/resume";

// resume.io-style level naming (2026-08-30 redesign) — replaces the old
// ProficiencyDots (five 6px dots, genuinely too small to reliably click,
// per direct user feedback) with a real dropdown. Same 1-5 numeric scale
// underneath (proficiencyLevelSchema, unchanged) — only the input control
// and its labels changed, so no data migration needed for existing
// resumes that already have a level set. The names are `Builder.level.<n>`.

const LEVELS = Array.from(
  { length: PROFICIENCY_LEVEL_MAX - PROFICIENCY_LEVEL_MIN + 1 },
  (_, index) => PROFICIENCY_LEVEL_MIN + index,
);

export function ProficiencyLevelSelect({
  level,
  onChange,
  label,
}: {
  level: number | null | undefined;
  onChange: (level: number | null) => void;
  label: string;
}) {
  const t = useUiText("Builder.level");
  return (
    <Select
      value={level != null ? String(level) : ""}
      onValueChange={(next) => onChange(next ? Number(next) : null)}
    >
      <SelectTrigger
        aria-label={t("ariaLabel", { name: label })}
        size="sm"
        className="w-[132px] shrink-0"
      >
        <SelectValue placeholder={t("none")}>
          {(current: string) => (current ? t(current) : t("none"))}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="">{t("none")}</SelectItem>
        {LEVELS.map((value) => (
          <SelectItem key={value} value={String(value)}>
            {t(String(value))}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
