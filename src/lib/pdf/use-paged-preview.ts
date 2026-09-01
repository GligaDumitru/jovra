"use client";

import { type RefObject, useEffect, useState } from "react";

import type { PageFormat } from "@/lib/validations/resume";

import { PAGE_FORMAT_HEIGHT_PX } from "./page-dimensions";

// Layers CSS-multi-column page-browsing on top of useOnePageFit's own
// compression pass (Epic 5, unchanged) — this hook only decides how to
// *browse* whatever content remains after compression, never how much to
// compress. Callers must call useOnePageFit first and this hook second in
// the same component: React fires effects in declaration order, and this
// hook's measurement (below) needs the DOM already reflecting the settled,
// compressed layout, not the pre-compression one.
//
// Mechanism: sets `--page-column-width`/`--page-height` custom properties
// on each of `columnRefs` (consumed by the `[data-paginated="true"]` CSS
// rules in template-styles.ts, which turn those elements into CSS
// multi-column containers) — the browser's own column-breaking engine does
// the actual height-based page-splitting, no custom pagination algorithm
// needed. `column-width` is set to each column's own `clientWidth` —
// deliberately matching the same number used as that column's horizontal
// scroll stride below, so each full `scrollLeft` increment lands exactly on
// a column boundary with no adjacent-column bleed.
//
// Single-column templates (minimal/modern/classic) pass `columnRefs =
// [sheetRef]` — the same element as `pageRef`, reproducing the original
// one-element behavior exactly. Professional/Essential pass `columnRefs =
// [sidebarStackRef, mainStackRef]` instead: `.resume-sheet` itself stays a
// CSS Grid container there (needed so the two columns can flow at
// independent heights at all, see resume-preview.tsx's own comment), and a
// box can't be a multi-column formatting context and a grid container at
// once — but each *child* of a grid container is free to be its own
// multi-column box, so paginating the two column elements individually,
// rather than `.resume-sheet` as a whole, sidesteps that restriction
// entirely. `pageRef` (always `.resume-sheet`) is only used as a liveness
// check (its own clientWidth being nonzero, confirming it's actually laid
// out) — the page *height* itself comes from the fixed
// PAGE_FORMAT_HEIGHT_PX constant, not from pageRef's own width, since
// `.resume-sheet`'s clientWidth in paginated mode no longer represents the
// whole page's width (see page-dimensions.ts's comment on the
// resume-sheet-page-frame wrapper). `totalPages` is the max page count
// across every column, so the shorter column just shows trailing blank
// space on the last page rather than capping navigation early; and
// `goToPage` scrolls every column to the same page index together, using
// each column's own `clientWidth` as its stride.
export function usePagedPreview(
  pageRef: RefObject<HTMLElement | null>,
  columnRefs: RefObject<HTMLElement | null>[],
  enabled: boolean,
  dependencyKey: string,
  pageFormat: PageFormat,
) {
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    const pageEl = pageRef.current;
    const columns = columnRefs
      .map((ref) => ref.current)
      .filter((el): el is HTMLElement => el !== null);
    if (!enabled || !pageEl || columns.length === 0) {
      return;
    }
    if (pageEl.clientWidth === 0) {
      return;
    }
    // The full physical page height (page-dimensions.ts), not derived
    // from pageEl's own clientWidth — see that file's own comment for
    // why a fixed value is correct here specifically, unlike
    // useOnePageFit's still-width-relative aspect-ratio check.
    const height = PAGE_FORMAT_HEIGHT_PX[pageFormat];
    pageEl.style.setProperty("--page-height", `${height}px`);

    // Reading scrollWidth right after setting the column properties forces
    // a synchronous layout per column — deliberate, so each is measured
    // against the CSS it actually produced, not a stale one.
    let pages = 1;
    for (const column of columns) {
      const columnWidth = column.clientWidth;
      if (columnWidth === 0) {
        continue;
      }
      column.style.setProperty("--page-height", `${height}px`);
      column.style.setProperty("--page-column-width", `${columnWidth}px`);
      pages = Math.max(pages, Math.round(column.scrollWidth / columnWidth));
    }
    setTotalPages(pages);
    setPage((current) => Math.min(current, pages - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, dependencyKey, pageFormat]);

  const goToPage = (index: number) => {
    const clamped = Math.max(0, Math.min(index, totalPages - 1));
    for (const ref of columnRefs) {
      const el = ref.current;
      if (!el) {
        continue;
      }
      // "smooth" doesn't reliably animate scrollLeft on an overflow:hidden
      // box — confirmed directly (scrollTo({behavior:"smooth"}) silently
      // stalls a few pixels in and never reaches its target here), unlike
      // overflow:auto/scroll where it's well-supported. Instant jump instead
      // of a broken/no-op "animation" that would otherwise leave the visible
      // page permanently out of sync with the "n / N" label.
      el.scrollTo({ left: clamped * el.clientWidth, behavior: "instant" });
    }
    setPage(clamped);
  };

  return { page, totalPages, goToPage };
}
