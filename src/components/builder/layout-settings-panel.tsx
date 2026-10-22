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
import {
  PAGE_MARGIN_MAX,
  PAGE_MARGIN_MIN,
  SPACING_PT_MAX,
  SPACING_PT_MIN,
  defaultLayoutSettings,
  type DateFormat,
  type LayoutSettingsInput,
  type PageFormat,
} from "@/lib/validations/resume";

const PAGE_FORMAT_LABELS: Record<PageFormat, string> = { a4: "A4", letter: "US Letter" };
const DATE_FORMAT_LABELS: Record<DateFormat, string> = {
  iso: "2022-03",
  "short-month-year": "Mar 2022",
  "numeric-slash": "03/2022",
};

// Same raw <input type="range"> pattern as text-settings-panel.tsx's own
// Line height slider — a drag handle + track, with the live value shown
// next to the label, matching the reference's own margins-and-paddings
// panel (a slider per row, not a number box).
function SliderField({
  id,
  label,
  unit,
  min,
  max,
  step,
  fallback,
  value,
  onChange,
}: {
  id: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  fallback: number;
  value: number | null;
  onChange: (value: number) => void;
}) {
  const current = value ?? fallback;
  // "in" fields step by 0.1 — toFixed avoids floating-point noise like
  // "0.30000000000000004" from repeated slider drags; "pt" fields always
  // land on whole numbers already.
  const displayValue = unit === "in" ? current.toFixed(2) : String(current);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        <span className="t-body text-muted-foreground">{`${displayValue} ${unit}`}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={current}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full"
      />
    </div>
  );
}

// Epic 8c's "Margins & paddings" — the reference's 7 controls become 6
// here: "Header & Footer" (a third inches control, distinct from Top &
// bottom) isn't built, since Jovra's templates have no running
// header/footer region separate from ordinary page padding for a third
// control to move.
export function LayoutSettingsPanel({
  value,
  onChange,
}: {
  value: LayoutSettingsInput;
  onChange: (value: LayoutSettingsInput) => void;
}) {
  const hasOverride = Object.values(value).some((field) => field !== null);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="layout-format">Format</Label>
        <Select
          value={value.pageFormat ?? ""}
          onValueChange={(next) =>
            onChange({ ...value, pageFormat: next ? (next as PageFormat) : null })
          }
        >
          <SelectTrigger id="layout-format" className="w-full">
            <SelectValue placeholder="A4 (default)">
              {(current: string) =>
                current ? PAGE_FORMAT_LABELS[current as PageFormat] : "A4 (default)"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">A4 (default)</SelectItem>
            <SelectItem value="letter">US Letter</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-6">
        <SliderField
          id="layout-margin-tb"
          label="Top & bottom margin"
          unit="in"
          min={PAGE_MARGIN_MIN}
          max={PAGE_MARGIN_MAX}
          // Quarter-inch steps from a 0.25in floor land cleanly on every
          // common margin preset (0.25/0.5/0.75/1/1.25/1.5) — 0.1in steps
          // from that same floor can never reach a whole number exactly
          // (e.g. 1in is 7.5 steps away), which also made it an invalid
          // target value for range inputs.
          step={0.25}
          fallback={0.5}
          value={value.marginTopBottom}
          onChange={(next) => onChange({ ...value, marginTopBottom: next })}
        />
        <SliderField
          id="layout-margin-lr"
          label="Left & right margin"
          unit="in"
          min={PAGE_MARGIN_MIN}
          max={PAGE_MARGIN_MAX}
          // Quarter-inch steps from a 0.25in floor land cleanly on every
          // common margin preset (0.25/0.5/0.75/1/1.25/1.5) — 0.1in steps
          // from that same floor can never reach a whole number exactly
          // (e.g. 1in is 7.5 steps away), which also made it an invalid
          // target value for range inputs.
          step={0.25}
          fallback={0.5}
          value={value.marginLeftRight}
          onChange={(next) => onChange({ ...value, marginLeftRight: next })}
        />
        <SliderField
          id="layout-section-gap"
          label="Between sections"
          unit="pt"
          min={SPACING_PT_MIN}
          max={SPACING_PT_MAX}
          step={1}
          fallback={18}
          value={value.sectionGap}
          onChange={(next) => onChange({ ...value, sectionGap: next })}
        />
        <SliderField
          id="layout-title-gap"
          label="Between titles & content"
          unit="pt"
          min={SPACING_PT_MIN}
          max={SPACING_PT_MAX}
          step={1}
          fallback={6}
          value={value.titleGap}
          onChange={(next) => onChange({ ...value, titleGap: next })}
        />
        <SliderField
          id="layout-entry-gap"
          label="Between content blocks"
          unit="pt"
          min={SPACING_PT_MIN}
          max={SPACING_PT_MAX}
          step={1}
          fallback={9}
          value={value.entryGap}
          onChange={(next) => onChange({ ...value, entryGap: next })}
        />
        <SliderField
          id="layout-content-gap"
          label="Inside the content block"
          unit="pt"
          min={SPACING_PT_MIN}
          max={SPACING_PT_MAX}
          step={1}
          fallback={3}
          value={value.contentGap}
          onChange={(next) => onChange({ ...value, contentGap: next })}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="layout-date-format">Date format</Label>
        <Select
          value={value.dateFormat ?? ""}
          onValueChange={(next) =>
            onChange({ ...value, dateFormat: next ? (next as DateFormat) : null })
          }
        >
          <SelectTrigger id="layout-date-format" className="w-full">
            <SelectValue placeholder="2022-03 (default)">
              {(current: string) =>
                current ? DATE_FORMAT_LABELS[current as DateFormat] : "2022-03 (default)"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">2022-03 (default)</SelectItem>
            <SelectItem value="short-month-year">Mar 2022</SelectItem>
            <SelectItem value="numeric-slash">03/2022</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {hasOverride && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => onChange(defaultLayoutSettings)}
        >
          Reset to template defaults
        </Button>
      )}
    </div>
  );
}
