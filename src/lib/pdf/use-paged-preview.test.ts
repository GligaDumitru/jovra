// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";

import { PAGE_FORMAT_HEIGHT_PX } from "@/lib/pdf/page-dimensions";
import { usePagedPreview } from "@/lib/pdf/use-paged-preview";

function makeEl({ clientWidth, scrollWidth }: { clientWidth: number; scrollWidth: number }) {
  const el = document.createElement("div");
  Object.defineProperty(el, "clientWidth", { value: clientWidth, configurable: true });
  Object.defineProperty(el, "scrollWidth", { value: scrollWidth, configurable: true });
  el.scrollTo = () => {};
  return el;
}

function renderPaged({
  pageEl,
  columns,
  enabled = true,
  pageFormat = "a4" as const,
}: {
  pageEl: HTMLElement | null;
  columns: (HTMLElement | null)[];
  enabled?: boolean;
  pageFormat?: "a4" | "letter";
}) {
  return renderHook(() => {
    const pageRef = useRef<HTMLElement | null>(pageEl);
    const columnRefs = columns.map((c) => {
      const ref = useRef<HTMLElement | null>(c);
      return ref;
    });
    return usePagedPreview(pageRef, columnRefs, enabled, "key", pageFormat);
  });
}

describe("usePagedPreview", () => {
  it("reports a single page when the column's content fits without scrolling", () => {
    const pageEl = makeEl({ clientWidth: 800, scrollWidth: 800 });
    const column = makeEl({ clientWidth: 800, scrollWidth: 800 });

    const { result } = renderPaged({ pageEl, columns: [column] });

    expect(result.current.totalPages).toBe(1);
    expect(result.current.page).toBe(0);
  });

  it("computes totalPages from how many column-widths the content spans", () => {
    const pageEl = makeEl({ clientWidth: 800, scrollWidth: 800 });
    const column = makeEl({ clientWidth: 800, scrollWidth: 800 * 3 });

    const { result } = renderPaged({ pageEl, columns: [column] });

    expect(result.current.totalPages).toBe(3);
  });

  it("takes the max page count across multiple columns (Professional/Essential's two stacks)", () => {
    const pageEl = makeEl({ clientWidth: 800, scrollWidth: 800 });
    const sidebar = makeEl({ clientWidth: 800, scrollWidth: 800 * 2 });
    const main = makeEl({ clientWidth: 800, scrollWidth: 800 * 4 });

    const { result } = renderPaged({ pageEl, columns: [sidebar, main] });

    expect(result.current.totalPages).toBe(4);
  });

  it("sets the --page-height custom property to the fixed physical page height for the format", () => {
    const pageEl = makeEl({ clientWidth: 800, scrollWidth: 800 });
    const column = makeEl({ clientWidth: 800, scrollWidth: 800 });

    renderPaged({ pageEl, columns: [column] });

    expect(pageEl.style.getPropertyValue("--page-height")).toBe(`${PAGE_FORMAT_HEIGHT_PX.a4}px`);
  });

  it("uses Letter's own physical page height when that's the format", () => {
    const pageEl = makeEl({ clientWidth: 800, scrollWidth: 800 });
    const column = makeEl({ clientWidth: 800, scrollWidth: 800 });

    renderPaged({ pageEl, columns: [column], pageFormat: "letter" });

    expect(pageEl.style.getPropertyValue("--page-height")).toBe(
      `${PAGE_FORMAT_HEIGHT_PX.letter}px`,
    );
  });

  it("does nothing when disabled", () => {
    const pageEl = makeEl({ clientWidth: 800, scrollWidth: 800 * 3 });
    const column = makeEl({ clientWidth: 800, scrollWidth: 800 * 3 });

    const { result } = renderPaged({ pageEl, columns: [column], enabled: false });

    expect(result.current.totalPages).toBe(1);
    expect(pageEl.style.getPropertyValue("--page-height")).toBe("");
  });

  it("goToPage clamps to the valid page range", () => {
    const pageEl = makeEl({ clientWidth: 800, scrollWidth: 800 });
    const column = makeEl({ clientWidth: 800, scrollWidth: 800 * 3 });
    const { result } = renderPaged({ pageEl, columns: [column] });

    act(() => result.current.goToPage(99));
    expect(result.current.page).toBe(2); // totalPages - 1

    act(() => result.current.goToPage(-5));
    expect(result.current.page).toBe(0);
  });

  it("scrolls every column to the same page index", () => {
    const pageEl = makeEl({ clientWidth: 800, scrollWidth: 800 });
    const col1 = makeEl({ clientWidth: 800, scrollWidth: 800 * 3 });
    const col2 = makeEl({ clientWidth: 800, scrollWidth: 800 * 3 });
    let scrolledTo1: number | undefined;
    let scrolledTo2: number | undefined;
    col1.scrollTo = ((opts: ScrollToOptions) => {
      scrolledTo1 = opts.left;
    }) as typeof col1.scrollTo;
    col2.scrollTo = ((opts: ScrollToOptions) => {
      scrolledTo2 = opts.left;
    }) as typeof col2.scrollTo;

    const { result } = renderPaged({ pageEl, columns: [col1, col2] });
    act(() => result.current.goToPage(2));

    expect(scrolledTo1).toBe(1600);
    expect(scrolledTo2).toBe(1600);
  });

  it("with deferred, waits for the caller's measure (spec 0010, AC-7)", () => {
    const pageEl = makeEl({ clientWidth: 800, scrollWidth: 800 });
    const column = makeEl({ clientWidth: 800, scrollWidth: 800 * 2 });

    const { result, rerender } = renderHook(
      ({ key }) => {
        const pageRef = useRef<HTMLElement | null>(pageEl);
        const columnRef = useRef<HTMLElement | null>(column);
        return usePagedPreview(pageRef, [columnRef], true, key, "a4", true);
      },
      { initialProps: { key: "key-1" } },
    );

    expect(result.current.totalPages).toBe(1);
    expect(pageEl.style.getPropertyValue("--page-height")).toBe("");

    const first = result.current.measure;
    rerender({ key: "key-2" });
    // A fresh column refs array each render still keeps measure stable.
    expect(result.current.measure).toBe(first);

    act(() => result.current.measure());

    expect(result.current.totalPages).toBe(2);
    expect(pageEl.style.getPropertyValue("--page-height")).toBe(`${PAGE_FORMAT_HEIGHT_PX.a4}px`);
  });
});
