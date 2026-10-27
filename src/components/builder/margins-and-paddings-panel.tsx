"use client";

import { useId } from "react";

import { Button } from "@/components/ui/button";
import { RangeSlider } from "@/components/ui/range-slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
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

// Mockup-faithful recreation of docs/design/margins-panel.png (track/knob
// geometry, colors, row pitch, column widths), wired to the real
// LayoutSettingsInput — this is what the Customize > Layout tab renders,
// replacing the old plain-<input type="range">-styled LayoutSettingsPanel.
// Two differences from the raw mockup, both forced by the real schema:
// - pt sliders span SPACING_PT_MIN-SPACING_PT_MAX (0-36), not the
//   mockup's own 2-98 — the mockup's exact knob percentages only applied
//   to that invented range and don't carry over to the real one.
// - No "Header & Footer" row — no Jovra template has a running
//   header/footer region distinct from ordinary page padding for a third
//   inches control to move (the same reasoning the old panel documented).
const PAGE_FORMAT_LABELS: Record<PageFormat, string> = {
  a4: "A4 (8.27” x 11.69”)",
  letter: "Letter (8.5” x 11”)",
};

const DATE_FORMAT_LABELS: Record<DateFormat, string> = {
  iso: "2022-03",
  "short-month-year": "Mar 2022",
  "numeric-slash": "03/2022",
};

const SLIDER_CONFIG: Record<
  "marginTopBottom" | "marginLeftRight" | "sectionGap" | "titleGap" | "entryGap" | "contentGap",
  { unit: "in" | "pt"; min: number; max: number; step: number; fallback: number; label: string }
> = {
  marginTopBottom: {
    unit: "in",
    min: PAGE_MARGIN_MIN,
    max: PAGE_MARGIN_MAX,
    // Quarter-inch steps from a 0.25in floor land cleanly on every common
    // margin preset (0.25/0.5/0.75/1/1.25/1.5) — 0.1in steps from that
    // same floor can never reach a whole number exactly (e.g. 1in is 7.5
    // steps away), which also made it an invalid target value for range
    // inputs.
    step: 0.25,
    fallback: 0.5,
    label: "Top & bottom",
  },
  marginLeftRight: {
    unit: "in",
    min: PAGE_MARGIN_MIN,
    max: PAGE_MARGIN_MAX,
    step: 0.25,
    fallback: 0.5,
    label: "Left & right",
  },
  sectionGap: {
    unit: "pt",
    min: SPACING_PT_MIN,
    max: SPACING_PT_MAX,
    step: 1,
    fallback: 18,
    label: "Between sections",
  },
  titleGap: {
    unit: "pt",
    min: SPACING_PT_MIN,
    max: SPACING_PT_MAX,
    step: 1,
    fallback: 6,
    label: "Between Titles & Content",
  },
  entryGap: {
    unit: "pt",
    min: SPACING_PT_MIN,
    max: SPACING_PT_MAX,
    step: 1,
    fallback: 9,
    label: "Between Content blocks",
  },
  contentGap: {
    unit: "pt",
    min: SPACING_PT_MIN,
    max: SPACING_PT_MAX,
    step: 1,
    fallback: 3,
    label: "Inside the content block",
  },
};

// Integers show bare ("1 in", "24 pt"); a non-integer ("0.50 in") shows
// two decimals — matches toFixed(2) only when the value isn't already a
// whole number.
function formatPillValue(value: number, unit: "in" | "pt"): string {
  const display = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return `${display} ${unit}`;
}

// "stacked" (Format): label above a full-width select. "inline" (Date
// format): label in its own 188px column beside the select, matching the
// slider rows' own label column so the two row types line up. "" stands
// in for null the same way personalDetails.locale already does elsewhere
// in this app — Base UI's Select needs a stable string value, never
// undefined — converted back to null on the way out.
function SettingsSelect({
  id,
  label,
  value,
  onChange,
  options,
  variant = "stacked",
  selectWidth,
  className,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  variant?: "stacked" | "inline";
  // Only meaningful for "inline" — pass a number for a fixed pixel-exact
  // width (the standalone demo), omit it to flex-fill the row instead.
  selectWidth?: number;
  className?: string;
}) {
  return (
    <div className={cn(variant === "stacked" ? "flex flex-col" : "flex items-center", className)}>
      <label
        htmlFor={id}
        className={cn(
          "text-[13px] text-[#828A9F]",
          variant === "stacked" ? "mb-[17px]" : "w-[188px] shrink-0",
        )}
      >
        {label}
      </label>
      <Select value={value} onValueChange={(next) => onChange(next ?? "")}>
        <SelectTrigger
          id={id}
          // !-prefixed arbitrary variants: the shared SelectTrigger bakes
          // its chevron's own size/color classes directly onto the <svg>
          // (not inherited from the trigger), so an unprefixed override
          // here would sit at equal specificity and win or lose by
          // arbitrary source order. !important makes it deterministic.
          // !h-[43px]: the shared trigger's own height comes from a
          // data-[size=default]:h-[38px] variant, which compiles to a
          // higher-specificity selector than a plain utility class — only
          // !important reliably wins against it.
          className={cn(
            "!h-[43px] justify-between rounded-[6px] border-0 bg-[#D9DDE9] pr-4 pl-3.5 text-[15px] font-normal text-[#666E80] [&_svg]:!size-3 [&_svg]:!text-[#828A9F]",
            (variant === "stacked" || selectWidth === undefined) && "w-full",
          )}
          style={
            variant === "inline" && selectWidth !== undefined ? { width: selectWidth } : undefined
          }
        >
          {/* Base UI's SelectValue renders the raw value as text unless
          given a render function — it doesn't look up the matching
          SelectItem's children on its own. */}
          <SelectValue>
            {(current: string) =>
              options.find((option) => option.value === current)?.label ?? current
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value || "default"} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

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
  unit: "in" | "pt";
  min: number;
  max: number;
  step: number;
  fallback: number;
  value: number | null;
  onChange: (value: number) => void;
}) {
  const current = value ?? fallback;
  const pillText = formatPillValue(current, unit);

  return (
    // Flex, not grid gap — the label sits flush against the slider (no
    // gap between col 1 and col 2 in the mockup) while the pill gets its
    // own 14px gap from the slider, two different spacings a single
    // grid-gap value can't express.
    <div className="flex items-center">
      <label htmlFor={id} className="w-[188px] shrink-0 text-[13px] text-[#828A9F]">
        {label}
      </label>
      <RangeSlider
        id={id}
        value={current}
        min={min}
        max={max}
        step={step}
        onChange={onChange}
        ariaLabel={label}
        ariaValueText={pillText}
      />
      <div className="ml-[14px] flex h-8 w-[65px] shrink-0 items-center justify-center rounded-[6px] bg-[#E7E9F3] text-[15px] text-[#828A9F] tabular-nums">
        {pillText}
      </div>
    </div>
  );
}

export function MarginsAndPaddingsPanel({
  value,
  onChange,
}: {
  value: LayoutSettingsInput;
  onChange: (value: LayoutSettingsInput) => void;
}) {
  // useId, not a hardcoded string — two panel instances on one page (e.g.
  // the demo route's default/min/max states) would otherwise collide on
  // duplicate DOM ids, breaking label association and producing invalid
  // HTML.
  const uid = useId();
  const hasOverride = Object.values(value).some((field) => field !== null);

  return (
    <div className="flex w-full flex-col">
      <SettingsSelect
        id={`${uid}-format`}
        label="Format"
        value={value.pageFormat ?? ""}
        onChange={(next) => onChange({ ...value, pageFormat: next ? (next as PageFormat) : null })}
        options={[
          { value: "", label: "A4 (default)" },
          { value: "a4", label: PAGE_FORMAT_LABELS.a4 },
          { value: "letter", label: PAGE_FORMAT_LABELS.letter },
        ]}
      />

      <h2 className="mt-[41px] text-[11px] font-bold tracking-[0.14em] text-[#828A9F] uppercase">
        Margins &amp; paddings
      </h2>

      <div className="mt-[27px] flex flex-col gap-[29px]">
        {(Object.keys(SLIDER_CONFIG) as (keyof typeof SLIDER_CONFIG)[]).map((key) => {
          const config = SLIDER_CONFIG[key];
          return (
            <SliderField
              key={key}
              id={`${uid}-${key}`}
              label={config.label}
              unit={config.unit}
              min={config.min}
              max={config.max}
              step={config.step}
              fallback={config.fallback}
              value={value[key]}
              onChange={(next) => onChange({ ...value, [key]: next })}
            />
          );
        })}
      </div>

      <div className="mt-9">
        <SettingsSelect
          id={`${uid}-date-format`}
          label="Date format"
          value={value.dateFormat ?? ""}
          onChange={(next) =>
            onChange({ ...value, dateFormat: next ? (next as DateFormat) : null })
          }
          options={[
            { value: "", label: "2022-03 (default)" },
            { value: "iso", label: DATE_FORMAT_LABELS.iso },
            { value: "short-month-year", label: DATE_FORMAT_LABELS["short-month-year"] },
            { value: "numeric-slash", label: DATE_FORMAT_LABELS["numeric-slash"] },
          ]}
          variant="inline"
        />
      </div>

      {hasOverride && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-6 self-start"
          onClick={() => onChange(defaultLayoutSettings)}
        >
          Reset to template defaults
        </Button>
      )}
    </div>
  );
}
