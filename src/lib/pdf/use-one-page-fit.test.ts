// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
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
});
