"use client";

import { type RefObject, useEffect, useState } from "react";

import type { PageFormat } from "@/lib/validations/resume";

import { PAGE_FORMAT_WIDTH_PX } from "./page-dimensions";

// Mobile display-only scaling for the live preview — never changes
// `.resume-sheet`'s real physical width (that would break page-count parity
// with the PDF export), only visually shrinks it to fit a narrower
// container via `transform: scale()`, same technique template-picker.tsx's
// thumbnails already use.
//
// Two refs: `containerRef` is the flexible wrapper whose width drives the
// scale factor; `contentRef` is the fixed-width element being scaled, whose
// natural (unscaled) height is also needed — transform doesn't affect
// scrollHeight, so it's safe to read even after scaling. `scaledHeight` is
// what the caller sets as the wrapper's height, since transform doesn't
// shrink the space an element occupies in normal flow.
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
      // Never scale up past 1 — a wide container should show the sheet at
      // its real physical size, not stretched larger.
      const nextScale = Math.min(1, containerWidth / pageWidth);
      setScale(nextScale);
      setScaledHeight(naturalHeight * nextScale);
    };

    // Coalesce rapid ResizeObserver callbacks into one measurement per frame.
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
