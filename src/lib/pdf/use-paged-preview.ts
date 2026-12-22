"use client";

import { type RefObject, useCallback, useEffect, useRef, useState } from "react";

import type { PageFormat } from "@/lib/validations/resume";

import { PAGE_FORMAT_HEIGHT_PX } from "./page-dimensions";

// Layers CSS-multi-column page-browsing on top of useOnePageFit's own
// compression pass — this hook only decides how to browse whatever content
// remains after compression, never how much to compress. Callers must call
// useOnePageFit first in the same component, since this hook's measurement
// needs the DOM already reflecting the settled, compressed layout.
//
// Sets `--page-column-width`/`--page-height` on each of `columnRefs`,
// which the `[data-paginated="true"]` CSS rules turn into CSS multi-column
// containers — the browser's own column-breaking engine does the actual
// page-splitting. `column-width` matches the same number used as the
// horizontal scroll stride below, so each scroll increment lands exactly on
// a column boundary.
//
// Single-column templates pass `columnRefs = [sheetRef]`. Professional/
// Essential pass `[sidebarStackRef, mainStackRef]` instead, since
// `.resume-sheet` stays a CSS Grid container there and can't also be a
// multi-column box — but each grid child can, so paginating the two columns
// individually sidesteps that. `pageRef` is just a liveness check; page
// height comes from the fixed PAGE_FORMAT_HEIGHT_PX constant, since
// `.resume-sheet`'s clientWidth in paginated mode no longer represents the
// whole page width. `totalPages` is the max across every column, and
// `goToPage` scrolls every column together using each one's own clientWidth
// as its stride.
//
// Like useOnePageFit, it measures synchronously after every change unless
// `deferred` is set (spec 0010, AC-7: the builder only), in which case the
// caller runs the returned `measure` from its shared animation frame, after
// the fit.
export function usePagedPreview(
  pageRef: RefObject<HTMLElement | null>,
  columnRefs: RefObject<HTMLElement | null>[],
  enabled: boolean,
  dependencyKey: string,
  pageFormat: PageFormat,
  deferred = false,
) {
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Spec 0010, AC-6: goToPage travels up to BuilderShell inside the pager
  // info, so it must keep its identity between renders, and `measure` must
  // too, or the caller's frame would be scheduled again on every render.
  // The column refs arrive as a fresh array each render; read the latest
  // through a ref. Synced before the measuring effect below runs.
  const columnRefsRef = useRef(columnRefs);
  useEffect(() => {
    columnRefsRef.current = columnRefs;
  });

  const measure = useCallback(() => {
    const pageEl = pageRef.current;
    const columns = columnRefsRef.current
      .map((ref) => ref.current)
      .filter((el): el is HTMLElement => el !== null);
    if (!enabled || !pageEl || columns.length === 0) {
      return;
    }
    if (pageEl.clientWidth === 0) {
      return;
    }
    // Fixed physical page height (page-dimensions.ts), not derived from
    // pageEl's clientWidth like useOnePageFit's aspect-ratio check.
    const height = PAGE_FORMAT_HEIGHT_PX[pageFormat];
    pageEl.style.setProperty("--page-height", `${height}px`);

    // Reading scrollWidth right after setting properties forces a
    // synchronous layout, so each column is measured against current CSS.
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
  }, [pageRef, enabled, pageFormat]);

  useEffect(() => {
    if (!deferred) {
      measure();
    }
  }, [dependencyKey, measure, deferred]);

  const goToPage = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(index, totalPages - 1));
      for (const ref of columnRefsRef.current) {
        const el = ref.current;
        if (!el) {
          continue;
        }
        // "smooth" doesn't reliably animate scrollLeft on an overflow:hidden
        // box — it stalls partway and never reaches the target. Instant jump
        // instead, or the visible page desyncs from the "n / N" label.
        el.scrollTo({ left: clamped * el.clientWidth, behavior: "instant" });
      }
      setPage(clamped);
    },
    [totalPages],
  );

  return { page, totalPages, goToPage, measure };
}
