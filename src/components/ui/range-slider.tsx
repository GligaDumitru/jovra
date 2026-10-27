"use client";

import { GripVertical } from "lucide-react";

import { cn } from "@/lib/utils";

// Pixel-faithful recreation of the "Margins & Paddings" mockup's slider —
// a real <input type="range"> stretched invisibly over a custom-painted
// track + knob, so keyboard/screen-reader/touch behavior all come free
// from the native control while the visuals match the design exactly.
// trackWidth is optional: pass a number for a fixed pixel-exact track (the
// standalone demo), or omit it to let the track fill its flex/grid parent
// — the knob's own position is computed via a CSS calc() against 100%
// either way, so it stays correct at any container width without a
// ResizeObserver. knobWidth/knobHeight/trackHeight are the mockup's own
// measured values — override them for a different look without losing the
// pixel-perfect default.
export function RangeSlider({
  id,
  value,
  min,
  max,
  step,
  onChange,
  ariaLabel,
  ariaValueText,
  trackWidth,
  knobWidth = 23,
  knobHeight = 32,
  trackHeight = 7,
  className,
}: {
  id?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  ariaLabel: string;
  ariaValueText: string;
  trackWidth?: number;
  knobWidth?: number;
  knobHeight?: number;
  trackHeight?: number;
  className?: string;
}) {
  const percent = max === min ? 0 : (value - min) / (max - min);
  // The knob's own width is subtracted from the travel distance (via a
  // calc() against the container's actual 100%, fixed or fluid) so its
  // LEFT edge sits flush with the track's left edge at the minimum and its
  // RIGHT edge sits flush with the track's right edge at the maximum —
  // matching the mockup, where the knob never overhangs the track ends.
  const knobLeft = `calc((100% - ${knobWidth}px) * ${percent})`;

  return (
    <div
      className={cn(
        "relative",
        // Fluid mode must be a flex item that GROWS AND SHRINKS to fill
        // whatever space its siblings (e.g. a fixed-width label and pill)
        // leave behind — w-full alone resolves against the flex
        // container's own full width, not "remaining space", so paired
        // with shrink-0 it refused to shrink and pushed the row's other
        // children out past the container's right edge. Fixed mode keeps
        // shrink-0: a deliberately pixel-exact track (the standalone
        // demo) must never be shrunk by its siblings.
        trackWidth === undefined ? "min-w-0 flex-1" : "shrink-0",
        className,
      )}
      style={{ width: trackWidth, height: knobHeight }}
    >
      {/* The real input comes first in DOM order so the knob below — a
      later sibling — can react to it via Tailwind's peer-* variant, which
      only looks forward through the sibling chain. */}
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label={ariaLabel}
        aria-valuetext={ariaValueText}
        className="peer absolute inset-0 z-10 m-0 w-full cursor-pointer touch-pan-y appearance-none bg-transparent opacity-0 outline-none"
        style={{ height: knobHeight }}
      />
      <div
        className="absolute top-1/2 w-full -translate-y-1/2 rounded-full bg-[#E7E9F3]"
        style={{ height: trackHeight }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute top-0 flex items-center justify-center rounded-[6px] border border-[#E7EAF0] bg-[#EFF2F8] shadow-[0_2px_4px_rgba(120,130,160,0.25)] peer-focus-visible:ring-2 peer-focus-visible:ring-[#828A9F]/40"
        style={{ left: knobLeft, width: knobWidth, height: knobHeight }}
        aria-hidden="true"
      >
        <GripVertical className="size-2.5 text-[#9FA5B8]" strokeWidth={2.5} />
      </div>
    </div>
  );
}
