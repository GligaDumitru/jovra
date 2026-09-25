"use client";

import { type RefObject, useEffect, useState } from "react";

import type { PageFormat } from "@/lib/validations/resume";

// Portrait aspect ratio (height/width) per page format. Expressed as a
// ratio rather than a fixed pixel height since the live preview and the PDF
// export render the same component at very different widths — at any
// rendered width, one page's content is that width times this ratio.
export const PAGE_FORMAT_ASPECT_RATIO: Record<PageFormat, number> = {
  a4: 297 / 210,
  letter: 11 / 8.5,
};

const MAX_FIT_LEVEL = 3;

// Progressively tightens line-height, then spacing, then font-size (see the
// `--fit-*` custom properties in template-styles.ts) until content fits one
// page or every level's been tried. Never truncates — if it still overflows
// at max compression, `overflowing` stays true and content flows to a
// second page.
//
// Sets `data-fit-ready="true"` once settled — render-pdf.ts waits on that
// selector before calling page.pdf().
export function useOnePageFit(
  ref: RefObject<HTMLElement | null>,
  dependencyKey: string,
  pageFormat: PageFormat = "a4",
) {
  const [level, setLevel] = useState(0);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const el: HTMLElement | null = ref.current;
    if (!el) {
      return;
    }
    const aspectRatio = PAGE_FORMAT_ASPECT_RATIO[pageFormat];

    const fitsAtLevel = (testLevel: number): boolean => {
      el.setAttribute("data-fit-level", String(testLevel));
      // Reading scrollHeight right after the attribute change forces a
      // synchronous layout — deliberate here, so each candidate level is
      // measured against the CSS it actually produces, not a stale one.
      return el.scrollHeight <= el.clientWidth * aspectRatio;
    };

    let candidate = 0;
    while (candidate < MAX_FIT_LEVEL && !fitsAtLevel(candidate)) {
      candidate += 1;
    }
    // The loop's last fitsAtLevel call already left data-fit-level set to
    // `candidate` — one more measurement to know whether even max
    // compression was enough.
    const stillOverflowing = el.scrollHeight > el.clientWidth * aspectRatio;

    setLevel(candidate);
    setOverflowing(stillOverflowing);
    el.setAttribute("data-fit-ready", "true");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dependencyKey, pageFormat]);

  return { level, overflowing };
}
