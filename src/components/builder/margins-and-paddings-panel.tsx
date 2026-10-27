"use client";

import { useId } from "react";

import { RangeSlider } from "@/components/ui/range-slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { DateFormat, PageFormat } from "@/lib/validations/resume";

// Mockup-faithful recreation of docs/design/margins-panel.png. Reuses the
// app's real PageFormat/DateFormat enums (the two selects map 1:1 onto
// existing state), but the four spacing fields below use this file's own
// local type and 2-98pt range rather than the live LayoutSettingsInput's
// 0-36pt one — the mockup's own knob positions (see SLIDER_CONFIG) only
// reproduce exactly against a 2-98 range, and "Header & Footer" has no
// backing field in the real schema at all (layout-settings-panel.tsx's own
// comment: no template has a running header/footer region distinct from
// ordinary page padding for a third inches control to move). Reconciling
// those two range systems, and deciding whether Header & Footer becomes a
// real template-wired control, is a product/backend decision outside this
// frontend-only task — see the PR description for the full list.
export type MarginsAndPaddingsSettings = {
  format: PageFormat;
  headerFooterIn: number;
  topBottomIn: number;
  leftRightIn: number;
  sectionGapPt: number;
  titleContentGapPt: number;
  contentBlockGapPt: number;
  innerBlockGapPt: number;
  dateFormat: DateFormat;
};

export const defaultMarginsAndPaddingsSettings: MarginsAndPaddingsSettings = {
  format: "a4",
  headerFooterIn: 0.5,
  topBottomIn: 1,
  leftRightIn: 1,
  sectionGapPt: 24,
  titleContentGapPt: 24,
  contentBlockGapPt: 12,
  innerBlockGapPt: 2,
  dateFormat: "numeric-slash",
};

const PAGE_FORMAT_LABELS: Record<PageFormat, string> = {
  a4: "A4 (8.27” x 11.69”)",
  letter: "Letter (8.5” x 11”)",
};

const DATE_FORMAT_LABELS: Record<DateFormat, string> = {
  "numeric-slash": "DD/MM/YYYY",
  iso: "YYYY-MM-DD",
  "short-month-year": "MMM YYYY",
};

// pt fields: 2-98 reproduces the mockup's exact knob positions —
// (24-2)/96 = 22.9%, (12-2)/96 = 10.4% — a 0-start range doesn't.
// in fields: the mockup shows every inches slider parked at its own
// minimum, so each field's own default IS its min; max/step are a
// reasonable guess (noted in the PR description) since the mockup gives
// no signal for the top of the range.
const SLIDER_CONFIG = {
  headerFooterIn: { unit: "in", min: 0.5, max: 2, step: 0.05 },
  topBottomIn: { unit: "in", min: 1, max: 3, step: 0.05 },
  leftRightIn: { unit: "in", min: 1, max: 3, step: 0.05 },
  sectionGapPt: { unit: "pt", min: 2, max: 98, step: 1 },
  titleContentGapPt: { unit: "pt", min: 2, max: 98, step: 1 },
  contentBlockGapPt: { unit: "pt", min: 2, max: 98, step: 1 },
  innerBlockGapPt: { unit: "pt", min: 2, max: 98, step: 1 },
} as const satisfies Record<string, { unit: "in" | "pt"; min: number; max: number; step: number }>;

// Integers show bare ("1 in", "24 pt"); the mockup's one non-integer
// default ("0.50 in") shows two decimals — matches toFixed(2) only when
// the value isn't already a whole number.
function formatPillValue(value: number, unit: "in" | "pt"): string {
  const display = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return `${display} ${unit}`;
}

// "stacked" (Format): label above a full-width select. "inline" (Date
// format): label in its own 188px column beside the select, matching the
// slider rows' own label column so the two row types line up.
function SettingsSelect<T extends string>({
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
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  variant?: "stacked" | "inline";
  // Only meaningful for "inline" — the stacked variant's select is always
  // the full width of its own column instead.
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
      <Select value={value} onValueChange={(next) => onChange(next as T)}>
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
            variant === "stacked" && "w-full",
          )}
          style={variant === "inline" ? { width: selectWidth } : undefined}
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
            <SelectItem key={option.value} value={option.value}>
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
  value,
  onChange,
}: {
  id: string;
  label: string;
  unit: "in" | "pt";
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const pillText = formatPillValue(value, unit);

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
        value={value}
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
  value: MarginsAndPaddingsSettings;
  onChange: (value: MarginsAndPaddingsSettings) => void;
}) {
  // useId, not a hardcoded string — two panel instances on one page (e.g.
  // the demo route's default/min/max states) would otherwise collide on
  // duplicate DOM ids, breaking label association and producing invalid
  // HTML.
  const uid = useId();
  const sliderFields: {
    key: keyof typeof SLIDER_CONFIG;
    id: string;
    label: string;
  }[] = [
    { key: "headerFooterIn", id: `${uid}-header-footer`, label: "Header & Footer" },
    { key: "topBottomIn", id: `${uid}-top-bottom`, label: "Top & bottom" },
    { key: "leftRightIn", id: `${uid}-left-right`, label: "Left & right" },
    { key: "sectionGapPt", id: `${uid}-section-gap`, label: "Between sections" },
    { key: "titleContentGapPt", id: `${uid}-title-content-gap`, label: "Between Titles & Content" },
    { key: "contentBlockGapPt", id: `${uid}-content-block-gap`, label: "Between Content blocks" },
    { key: "innerBlockGapPt", id: `${uid}-inner-block-gap`, label: "Inside the content block" },
  ];

  return (
    // The mockup gives the content area's own width (824px) plus its left
    // offset (24px) from the panel's edge, not the panel's own total/right
    // padding — an inner fixed-width box keeps the 824px content width
    // exact regardless of how the outer padding is set, and the 24px
    // right-side value below is an assumption (unspecified in the mockup)
    // for visual symmetry.
    <div className="bg-white px-6 py-5">
      <div className="w-[824px]">
        <SettingsSelect
          id={`${uid}-format`}
          label="Format"
          value={value.format}
          onChange={(next) => onChange({ ...value, format: next })}
          options={(["a4", "letter"] as const).map((id) => ({
            value: id,
            label: PAGE_FORMAT_LABELS[id],
          }))}
        />

        <h2 className="mt-[41px] text-[11px] font-bold tracking-[0.14em] text-[#828A9F] uppercase">
          Margins &amp; paddings
        </h2>

        <div className="mt-[27px] flex flex-col gap-[29px]">
          {sliderFields.map(({ key, id, label }) => {
            const config = SLIDER_CONFIG[key];
            return (
              <SliderField
                key={key}
                id={id}
                label={label}
                unit={config.unit}
                min={config.min}
                max={config.max}
                step={config.step}
                value={value[key]}
                onChange={(next) => onChange({ ...value, [key]: next })}
              />
            );
          })}
        </div>

        <div className="mt-9 mb-6">
          <SettingsSelect
            id={`${uid}-date-format`}
            label="Date format"
            value={value.dateFormat}
            onChange={(next) => onChange({ ...value, dateFormat: next })}
            options={(["numeric-slash", "iso", "short-month-year"] as const).map((id) => ({
              value: id,
              label: DATE_FORMAT_LABELS[id],
            }))}
            variant="inline"
            selectWidth={612}
          />
        </div>
      </div>
    </div>
  );
}
