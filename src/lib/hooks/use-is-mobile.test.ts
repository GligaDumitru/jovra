// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useIsMobile } from "@/lib/hooks/use-is-mobile";

function stubMatchMedia(initialMatches: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  let currentMatches = initialMatches;
  const mql = {
    // A getter, not a plain field — `MediaQueryList.matches` is readonly
    // in the real DOM type, so tests can't reassign it directly; this
    // mirrors the real API by deriving it from mutable local state.
    get matches() {
      return currentMatches;
    },
    media: "",
    onchange: null,
    addEventListener: (_event: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_event: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.delete(listener);
    },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;

  const matchMediaMock = vi.fn().mockReturnValue(mql);
  window.matchMedia = matchMediaMock;

  return {
    matchMediaMock,
    fireChange: (matches: boolean) => {
      currentMatches = matches;
      for (const listener of listeners) {
        listener({ matches } as MediaQueryListEvent);
      }
    },
    listenerCount: () => listeners.size,
  };
}

describe("useIsMobile", () => {
  afterEach(() => {
    // @ts-expect-error -- test-only cleanup of a stubbed global
    delete window.matchMedia;
  });

  it("defaults to false when matchMedia isn't available at all", () => {
    // No matchMedia stub at all here — guards against jsdom's default
    // lack of matchMedia support crashing every consumer.
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
  });

  it("reflects the initial matchMedia result after mount", () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(true);
  });

  it("queries using the lg breakpoint (1024px) by default", () => {
    const { matchMediaMock } = stubMatchMedia(false);
    renderHook(() => useIsMobile());
    expect(matchMediaMock).toHaveBeenCalledWith("(max-width: 1023px)");
  });

  it("accepts a custom breakpoint", () => {
    const { matchMediaMock } = stubMatchMedia(false);
    renderHook(() => useIsMobile(768));
    expect(matchMediaMock).toHaveBeenCalledWith("(max-width: 767px)");
  });

  it("updates when the media query change event fires", () => {
    const { fireChange } = stubMatchMedia(false);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);

    act(() => fireChange(true));
    expect(result.current).toBe(true);

    act(() => fireChange(false));
    expect(result.current).toBe(false);
  });

  it("removes its change listener on unmount", () => {
    const { listenerCount, unmount } = (() => {
      const stub = stubMatchMedia(false);
      const rendered = renderHook(() => useIsMobile());
      return { ...stub, unmount: rendered.unmount };
    })();

    expect(listenerCount()).toBe(1);
    unmount();
    expect(listenerCount()).toBe(0);
  });
});
