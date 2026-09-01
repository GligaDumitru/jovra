"use client";

import { type RefObject, useEffect, useState } from "react";

import type { PageFormat } from "@/lib/validations/resume";

import { PAGE_FORMAT_WIDTH_PX } from "./page-dimensions";

// Mobile display-only scaling for the live resume/cover-letter preview —
// deliberately NOT part of the pagination/fit measurement pipeline
// (useOnePageFit, usePagedPreview), and must never feed back into it.
// Those hooks and the real PDF export (render-pdf.ts) all agree on
// rendering `.resume-sheet` at the real physical page width
// (PAGE_FORMAT_WIDTH_PX) — that agreement is what keeps the live
// preview's page count matching the exported PDF's page count
// (page-dimensions.ts's own comment), and it broke once already in this
// project's history. This hook never changes that width; it measures how
// much smaller a *flexible* container is than the physical page and
// returns a CSS `transform: scale()` factor to visually shrink the
// already-correctly-rendered-at-full-width content to fit — the same
// technique template-picker.tsx's thumbnails already use (a fixed
// `scale-[0.32]`), just computed dynamically instead of hardcoded.
//
// Two refs because scale and layout are two different concerns:
// `containerRef` is the flexible-width wrapper whose available width
// drives the scale factor; `contentRef` is the fixed-physical-width
// element actually being scaled, whose *natural* (unscaled) height this
// hook also needs — `scrollHeight`/`clientHeight` aren't affected by a
// CSS `transform` applied to the same element, so it's safe to read
// `contentRef`'s own natural height even after the caller applies the
// returned scale to it. `scaledHeight` is what the caller sets as the
// wrapper's own height (`transform` doesn't shrink the space an element
// occupies in normal flow, so without this the wrapper is left with a
// tall blank gap below the visually-shrunk content).
export function useContainerScale(
  containerRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  pageFormat: PageFormat,
): { scale: number; scaledHeight: number | null } {
  const [scale, setScale] = useState(1);
  const [scaledHeight, setScaledHeight] = useState<number | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content || typeof ResizeObserver === "undefined") {
      return;
    }

    const pageWidth = PAGE_FORMAT_WIDTH_PX[pageFormat];
    let frame: number | null = null;

    const measure = () => {
      frame = null;
      const containerWidth = container.clientWidth;
      const naturalHeight = content.scrollHeight;
      if (containerWidth === 0 || naturalHeight === 0) {
        return;
      }
      // Never scale *up* past 1 — a wide-enough container (desktop, a
      // large tablet) should render the sheet at its real physical size,
      // not stretched larger than the actual document.
      const nextScale = Math.min(1, containerWidth / pageWidth);
      setScale(nextScale);
      setScaledHeight(naturalHeight * nextScale);
    };

    // Coalesce rapid resize/orientation-change/content-growth callbacks
    // into one measurement per frame — ResizeObserver can fire many times
    // in a row during a drag-resize or an in-flight orientation change,
    // and there's no reason to recompute more than once per paint.
    const observer = new ResizeObserver(() => {
      if (frame === null) {
        frame = requestAnimationFrame(measure);
      }
    });
    observer.observe(container);
    observer.observe(content);
    measure();

    return () => {
      observer.disconnect();
      if (frame !== null) {
        cancelAnimationFrame(frame);
      }
    };
  }, [containerRef, contentRef, pageFormat]);

  return { scale, scaledHeight };
}
