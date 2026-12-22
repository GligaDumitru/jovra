// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";

import { PAGE_FORMAT_ASPECT_RATIO, useOnePageFit } from "@/lib/pdf/use-one-page-fit";

// jsdom doesn't compute real layout, so scrollHeight/clientWidth are
// stubbed per test to drive the fitting loop deterministically.
function makeElement({
  clientWidth,
  scrollHeightByLevel,
}: {
  clientWidth: number;
  // One entry per data-fit-level the hook tries, in order — lets a test
  // simulate "still overflows at level 0 and 1, fits at level 2" etc.
  scrollHeightByLevel: number[];
}) {
  const el = document.createElement("div");
  Object.defineProperty(el, "clientWidth", { value: clientWidth, configurable: true });
  let level = 0;
  Object.defineProperty(el, "scrollHeight", {
    get: () => scrollHeightByLevel[Math.min(level, scrollHeightByLevel.length - 1)],
    configurable: true,
  });
  const originalSetAttribute = el.setAttribute.bind(el);
  el.setAttribute = (name, value) => {
    if (name === "data-fit-level") {
      level = Number(value);
    }
    return originalSetAttribute(name, value);
  };
  return el;
}

function renderWithElement(el: HTMLElement, dependencyKey: string, pageFormat?: "a4" | "letter") {
  return renderHook(() => {
    const ref = useRef<HTMLElement | null>(el);
    return useOnePageFit(ref, dependencyKey, pageFormat);
  });
}

describe("useOnePageFit", () => {
  it("stays at level 0 and isn't overflowing when content already fits", () => {
    const aspectRatio = PAGE_FORMAT_ASPECT_RATIO.a4;
    const el = makeElement({ clientWidth: 800, scrollHeightByLevel: [800 * aspectRatio - 10] });

    const { result } = renderWithElement(el, "key-1");

    expect(result.current.level).toBe(0);
    expect(result.current.overflowing).toBe(false);
    expect(el.getAttribute("data-fit-ready")).toBe("true");
  });

  it("escalates through compression levels until content fits", () => {
    const aspectRatio = PAGE_FORMAT_ASPECT_RATIO.a4;
    const fits = 800 * aspectRatio - 10;
    const overflows = 800 * aspectRatio + 500;
    // Overflows at levels 0 and 1, fits at level 2.
    const el = makeElement({ clientWidth: 800, scrollHeightByLevel: [overflows, overflows, fits] });

    const { result } = renderWithElement(el, "key-1");

    expect(result.current.level).toBe(2);
    expect(result.current.overflowing).toBe(false);
  });

  it("applies level 3 to the sheet and stops overflowing when only level 3 fits", () => {
    const aspectRatio = PAGE_FORMAT_ASPECT_RATIO.a4;
    const fits = 800 * aspectRatio - 10;
    const overflows = 800 * aspectRatio + 500;
    // Overflows at levels 0 to 2, fits once level 3's smaller font is on.
    const el = makeElement({
      clientWidth: 800,
      scrollHeightByLevel: [overflows, overflows, overflows, fits],
    });

    const { result } = renderWithElement(el, "key-1");

    expect(el.getAttribute("data-fit-level")).toBe("3");
    expect(result.current.level).toBe(3);
    expect(result.current.overflowing).toBe(false);
  });

  it("reports overflowing when content doesn't fit even at max compression", () => {
    const aspectRatio = PAGE_FORMAT_ASPECT_RATIO.a4;
    const overflows = 800 * aspectRatio + 500;
    const el = makeElement({
      clientWidth: 800,
      scrollHeightByLevel: [overflows, overflows, overflows, overflows],
    });

    const { result } = renderWithElement(el, "key-1");

    expect(result.current.level).toBe(3); // MAX_FIT_LEVEL
    expect(result.current.overflowing).toBe(true);
  });

  it("uses the letter aspect ratio (shorter/wider) when given pageFormat letter", () => {
    const aspectRatio = PAGE_FORMAT_ASPECT_RATIO.letter;
    expect(aspectRatio).toBeCloseTo(11 / 8.5);
    const fits = 800 * aspectRatio - 10;
    const el = makeElement({ clientWidth: 800, scrollHeightByLevel: [fits] });

    const { result } = renderWithElement(el, "key-1", "letter");

    expect(result.current.overflowing).toBe(false);
  });

  it("does nothing when the ref has no current element", () => {
    const { result } = renderHook(() => {
      const ref = useRef<HTMLElement | null>(null);
      return useOnePageFit(ref, "key-1");
    });

    expect(result.current.level).toBe(0);
    expect(result.current.overflowing).toBe(false);
  });

  // usePagedPreview imperatively sets --page-height/--page-column-width via
  // el.style.setProperty, which React never resets between renders. For a
  // two-column template, PAGINATION_CSS forces .sidebar-stack/.main-stack
  // to exactly one page's height whenever --page-height is set — so a
  // stale value left over from the previous settle would make a
  // near-empty two-column resume measure as "a full page tall" on the
  // next render, permanently tripping compression and silently
  // overriding the user's own line-height setting. This hook must clear
  // both properties (on the element and on any sidebar-stack/main-stack
  // children) before measuring, so each render starts from a clean slate.
  it("clears stale --page-height/--page-column-width (on itself and its columns) before measuring", () => {
    const aspectRatio = PAGE_FORMAT_ASPECT_RATIO.a4;
    const el = makeElement({ clientWidth: 800, scrollHeightByLevel: [800 * aspectRatio - 10] });
    el.style.setProperty("--page-height", "1123px");
    el.style.setProperty("--page-column-width", "698px");
    const sidebar = document.createElement("div");
    sidebar.className = "sidebar-stack";
    sidebar.style.setProperty("--page-height", "1123px");
    const main = document.createElement("div");
    main.className = "main-stack";
    main.style.setProperty("--page-height", "1123px");
    el.append(sidebar, main);

    renderWithElement(el, "key-1");

    expect(el.style.getPropertyValue("--page-height")).toBe("");
    expect(el.style.getPropertyValue("--page-column-width")).toBe("");
    expect(sidebar.style.getPropertyValue("--page-height")).toBe("");
    expect(main.style.getPropertyValue("--page-height")).toBe("");
  });

  it("with deferred, waits for the caller's measure (spec 0010, AC-7)", () => {
    const aspectRatio = PAGE_FORMAT_ASPECT_RATIO.a4;
    const overflows = 800 * aspectRatio + 500;
    const fits = 800 * aspectRatio - 10;
    const el = makeElement({ clientWidth: 800, scrollHeightByLevel: [overflows, fits] });

    const { result } = renderHook(() => {
      const ref = useRef<HTMLElement | null>(el);
      return useOnePageFit(ref, "key-1", "a4", true);
    });

    expect(el.hasAttribute("data-fit-level")).toBe(false);
    expect(el.hasAttribute("data-fit-ready")).toBe(false);

    act(() => result.current.measure());

    expect(result.current.level).toBe(1);
    expect(result.current.overflowing).toBe(false);
    expect(el.getAttribute("data-fit-ready")).toBe("true");
  });

  it("keeps measure's identity while the page format holds", () => {
    const el = makeElement({ clientWidth: 800, scrollHeightByLevel: [10] });
    const { result, rerender } = renderHook(
      ({ key }) => {
        const ref = useRef<HTMLElement | null>(el);
        return useOnePageFit(ref, key, "a4", true);
      },
      { initialProps: { key: "key-1" } },
    );
    const first = result.current.measure;

    rerender({ key: "key-2" });

    expect(result.current.measure).toBe(first);
  });
});
