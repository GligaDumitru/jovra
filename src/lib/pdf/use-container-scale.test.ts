// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PAGE_FORMAT_WIDTH_PX } from "@/lib/pdf/page-dimensions";
import { useContainerScale } from "@/lib/pdf/use-container-scale";

function makeEl({ clientWidth, scrollHeight }: { clientWidth: number; scrollHeight: number }) {
  const el = document.createElement("div");
  Object.defineProperty(el, "clientWidth", { value: clientWidth, configurable: true });
  Object.defineProperty(el, "scrollHeight", { value: scrollHeight, configurable: true });
  return el;
}

// jsdom doesn't implement ResizeObserver — a minimal stub that records
// observed targets and lets tests trigger a callback manually, same
// spirit as use-paged-preview.test.ts's own makeEl helper for a
// browser-only measurement API jsdom lacks.
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  observed: Element[] = [];
  disconnected = false;
  constructor(public callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }
  observe(el: Element) {
    this.observed.push(el);
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
  trigger() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

function renderScale({
  containerEl,
  contentEl,
  pageFormat = "a4" as const,
}: {
  containerEl: HTMLElement | null;
  contentEl: HTMLElement | null;
  pageFormat?: "a4" | "letter";
}) {
  return renderHook(() => {
    const containerRef = useRef<HTMLElement | null>(containerEl);
    const contentRef = useRef<HTMLElement | null>(contentEl);
    return useContainerScale(containerRef, contentRef, pageFormat);
  });
}

describe("useContainerScale", () => {
  beforeEach(() => {
    FakeResizeObserver.instances = [];
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("scales down proportionally when the container is narrower than the physical page", () => {
    const containerEl = makeEl({ clientWidth: 397, scrollHeight: 0 }); // half of a4 width
    const contentEl = makeEl({ clientWidth: 0, scrollHeight: 2000 });

    const { result } = renderScale({ containerEl, contentEl });

    expect(result.current.scale).toBeCloseTo(397 / PAGE_FORMAT_WIDTH_PX.a4);
    expect(result.current.scaledHeight).toBeCloseTo(2000 * (397 / PAGE_FORMAT_WIDTH_PX.a4));
  });

  it("never scales up past 1 when the container is wider than the physical page", () => {
    const containerEl = makeEl({ clientWidth: 1600, scrollHeight: 0 });
    const contentEl = makeEl({ clientWidth: 0, scrollHeight: 1200 });

    const { result } = renderScale({ containerEl, contentEl });

    expect(result.current.scale).toBe(1);
    expect(result.current.scaledHeight).toBe(1200);
  });

  it("uses the Letter page width when that's the format", () => {
    const containerEl = makeEl({ clientWidth: 408, scrollHeight: 0 }); // half of letter width
    const contentEl = makeEl({ clientWidth: 0, scrollHeight: 1000 });

    const { result } = renderScale({ containerEl, contentEl, pageFormat: "letter" });

    expect(result.current.scale).toBeCloseTo(408 / PAGE_FORMAT_WIDTH_PX.letter);
  });

  it("does nothing when either ref is unset", () => {
    const { result } = renderScale({
      containerEl: null,
      contentEl: makeEl({ clientWidth: 0, scrollHeight: 1000 }),
    });
    expect(result.current.scale).toBe(1);
    expect(result.current.scaledHeight).toBeNull();
  });

  it("re-measures when the ResizeObserver fires again (e.g. content growing)", () => {
    const containerEl = makeEl({ clientWidth: 397, scrollHeight: 0 });
    const contentEl = makeEl({ clientWidth: 0, scrollHeight: 1000 });

    const { result } = renderScale({ containerEl, contentEl });
    const firstHeight = result.current.scaledHeight;

    Object.defineProperty(contentEl, "scrollHeight", { value: 2000, configurable: true });
    act(() => {
      FakeResizeObserver.instances[0]?.trigger();
    });

    expect(result.current.scaledHeight).not.toBe(firstHeight);
    expect(result.current.scaledHeight).toBeCloseTo(2000 * (397 / PAGE_FORMAT_WIDTH_PX.a4));
  });

  it("skips a zero-size measurement (e.g. mid-layout) rather than setting a degenerate scale", () => {
    const containerEl = makeEl({ clientWidth: 0, scrollHeight: 0 });
    const contentEl = makeEl({ clientWidth: 0, scrollHeight: 1000 });

    const { result } = renderScale({ containerEl, contentEl });

    expect(result.current.scale).toBe(1);
    expect(result.current.scaledHeight).toBeNull();
  });

  it("disconnects the observer on unmount", () => {
    const containerEl = makeEl({ clientWidth: 397, scrollHeight: 0 });
    const contentEl = makeEl({ clientWidth: 0, scrollHeight: 1000 });

    const { unmount } = renderScale({ containerEl, contentEl });
    const instance = FakeResizeObserver.instances[0];

    expect(instance?.disconnected).toBe(false);
    unmount();
    expect(instance?.disconnected).toBe(true);
  });

  it("does nothing when ResizeObserver isn't available in the environment", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const containerEl = makeEl({ clientWidth: 397, scrollHeight: 0 });
    const contentEl = makeEl({ clientWidth: 0, scrollHeight: 1000 });

    const { result } = renderScale({ containerEl, contentEl });

    expect(result.current.scale).toBe(1);
    expect(result.current.scaledHeight).toBeNull();
  });
});
