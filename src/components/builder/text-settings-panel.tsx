"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { FONT_LABELS } from "@/lib/resume/fonts";
import {
  FONT_IDS,
  FONT_SIZE_STEPS,
  LINE_HEIGHT_MAX,
  LINE_HEIGHT_MIN,
  defaultTextSettings,
  type FontId,
  type FontSizeStep,
  type TextSettingsInput,
} from "@/lib/validations/resume";

const FONT_SIZE_LABELS: Record<FontSizeStep, string> = { s: "S", m: "M", l: "L" };

// resume-preview.tsx's DEFAULT_LINE_HEIGHT_PERCENT mirror — every template's
// own CSS falls back to a 1.4 line-height (template-styles.ts), so this is
// what the slider shows/starts from before a user overrides it, not an
// arbitrary UI-only number.
const TEMPLATE_DEFAULT_LINE_HEIGHT = 140;

export function TextSettingsPanel({
  value,
  onChange,
}: {
  value: TextSettingsInput;
  onChange: (value: TextSettingsInput) => void;
}) {
  const t = useUiText("Builder.text");
  // Generic families are words to translate; Inter, Lora and Lato are names.
  const fontLabel = (id: FontId) =>
    id === "system-sans" ? t("sansSerif") : id === "system-serif" ? t("serif") : FONT_LABELS[id];
  const hasOverride = value.fontFamily || value.lineHeight || value.fontSize;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="text-font">{t("font")}</Label>
        {/* Base UI's Select needs a stable string value, never undefined —
        "" stands in for "no override" the same way personalDetails.locale
        already does, converted back to null on the way out. */}
        <Select
          value={value.fontFamily ?? ""}
          onValueChange={(next) =>
            onChange({ ...value, fontFamily: next ? (next as FontId) : null })
          }
        >
          <SelectTrigger id="text-font" className="w-full">
            <SelectValue placeholder={t("templateDefault")}>
              {(current: string) => (current ? fontLabel(current as FontId) : t("templateDefault"))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">{t("templateDefault")}</SelectItem>
            {FONT_IDS.map((id) => (
              <SelectItem key={id} value={id}>
                {fontLabel(id)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="text-line-height">{t("lineHeight")}</Label>
          <span className="t-body text-muted-foreground">
            {value.lineHeight ?? TEMPLATE_DEFAULT_LINE_HEIGHT}%
          </span>
        </div>
        <input
          id="text-line-height"
          type="range"
          min={LINE_HEIGHT_MIN}
          max={LINE_HEIGHT_MAX}
          step={5}
          value={value.lineHeight ?? TEMPLATE_DEFAULT_LINE_HEIGHT}
          onChange={(event) => onChange({ ...value, lineHeight: Number(event.target.value) })}
          className="w-full"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>{t("fontSize")}</Label>
        <div className="flex gap-1">
          {FONT_SIZE_STEPS.map((step) => {
            // "m" (100%) is every template's own built-in default — treated
            // as selected when no explicit override exists yet, so the
            // buttons never show *nothing* highlighted.
            const selected = value.fontSize ? value.fontSize === step : step === "m";
            return (
              <Button
                key={step}
                type="button"
                variant={selected ? "secondary" : "outline"}
                size="sm"
                onClick={() => onChange({ ...value, fontSize: step })}
              >
                {FONT_SIZE_LABELS[step]}
              </Button>
            );
          })}
        </div>
      </div>

      {hasOverride && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => onChange(defaultTextSettings)}
        >
          {t("reset")}
        </Button>
      )}
    </div>
  );
}
