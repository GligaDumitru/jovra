"use client";

import { type RefObject, useEffect, useState } from "react";

import type { PageFormat } from "@/lib/validations/resume";

// Portrait aspect ratio (height/width) per page format. The live preview
// panel and the PDF export render the exact same component (see
// resume-preview.tsx) at very different widths — an arbitrary
// builder-sidebar width vs. print's actual page content width — so the
// "one page" budget here is expressed as an aspect ratio rather than a
// fixed pixel height: at any given rendered width, one page's worth of
// content is that width times this ratio. That's what makes the same
// compression pass mean the same thing in both places without requiring
// the containers to be pixel-identical. US Letter is shorter/wider
// relative to A4 (11:8.5 vs 297:210mm), so the same content needs more
// compression, or overflows sooner, purely from the format choice (Epic
// 8c) — that's expected, not a bug to work around.
export const PAGE_FORMAT_ASPECT_RATIO: Record<PageFormat, number> = {
  a4: 297 / 210,
  letter: 11 / 8.5,
};

export const MAX_FIT_LEVEL = 3;

// Progressively tightens line-height, then spacing, then font-size — fixed
// priority order per the PRD (§5.6), each level a superset of the last
// (see the `--fit-*` custom properties in template-styles.ts) — until the
// content fits the one-page budget or every level has been tried. Never
// truncates: if it still overflows at max compression, `overflowing` stays
// true and the caller is expected to just let the content flow to a second
// page (resume-sheet has no height cap of its own).
//
// Sets `data-fit-ready="true"` on the element once settled — render-pdf.ts
// waits on that selector before calling page.pdf(), since this measurement
// pass needs a real DOM to run in Puppeteer's page too, not just the
// interactive browser preview.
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
