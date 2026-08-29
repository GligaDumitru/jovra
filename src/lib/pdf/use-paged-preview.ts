"use client";

import { type RefObject, useEffect, useState } from "react";

import type { PageFormat } from "@/lib/validations/resume";

import { PAGE_FORMAT_ASPECT_RATIO } from "./use-one-page-fit";

// Layers CSS-multi-column page-browsing on top of useOnePageFit's own
// compression pass (Epic 5, unchanged) — this hook only decides how to
// *browse* whatever content remains after compression, never how much to
// compress. Callers must call useOnePageFit first and this hook second in
// the same component: React fires effects in declaration order, and this
// hook's measurement (below) needs the DOM already reflecting the settled,
// compressed layout, not the pre-compression one.
//
// Mechanism: sets `--page-column-width`/`--page-height` custom properties
// on the ref'd element (consumed by the `[data-paginated="true"]` CSS rule
// in template-styles.ts, which turns the element into a CSS multi-column
// container) — the browser's own column-breaking engine does the actual
// height-based page-splitting, no custom pagination algorithm needed.
// `column-width` is set to the element's own `clientWidth` — deliberately
// matching the same number used as the horizontal scroll stride below, so
// each full `scrollLeft` increment lands exactly on a column boundary with
// no adjacent-column bleed. That's also why the `[data-paginated="true"]`
// rule zeroes the element's own left/right padding: page margins and
// column-width sharing one box only stay numerically equal if there's no
// padding silently eating into the content width on one side of the
// equation and not the other.
//
// Known, deliberate limitation: left/right page-margin padding doesn't
// render at all in this paginated builder view (top/bottom padding, by
// contrast, is untouched and renders correctly on every page, since it
// insets the shared vertical extent every column spans, not the part that
// caused the mismatch). PDF export is completely unaffected — it never
// sets data-paginated, runs its own independent useOnePageFit pass at its
// own true page width, and always keeps real margins on every page via
// Puppeteer's native pagination.
export function usePagedPreview(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  dependencyKey: string,
  pageFormat: PageFormat,
) {
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) {
      return;
    }
    const width = el.clientWidth;
    if (width === 0) {
      return;
    }
    const height = width * PAGE_FORMAT_ASPECT_RATIO[pageFormat];
    el.style.setProperty("--page-column-width", `${width}px`);
    el.style.setProperty("--page-height", `${height}px`);
    // Reading scrollWidth right after setting the column properties forces
    // a synchronous layout — deliberate, so this measures the real number
    // of columns the browser actually generated, not a stale one.
    const pages = Math.max(1, Math.round(el.scrollWidth / width));
    setTotalPages(pages);
    setPage((current) => Math.min(current, pages - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, dependencyKey, pageFormat]);

  const goToPage = (index: number) => {
    const el = ref.current;
    if (!el) {
      return;
    }
    const clamped = Math.max(0, Math.min(index, totalPages - 1));
    // "smooth" doesn't reliably animate scrollLeft on an overflow:hidden
    // box — confirmed directly (scrollTo({behavior:"smooth"}) silently
    // stalls a few pixels in and never reaches its target here), unlike
    // overflow:auto/scroll where it's well-supported. Instant jump instead
    // of a broken/no-op "animation" that would otherwise leave the visible
    // page permanently out of sync with the "n / N" label.
    el.scrollTo({ left: clamped * el.clientWidth, behavior: "instant" });
    setPage(clamped);
  };

  return { page, totalPages, goToPage };
}
