import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Not automatic under Vitest without `test.globals: true` (this project
// imports describe/it/expect explicitly instead) — without this, a
// component rendered by one test stays in the DOM for the next one in the
// same file, and `screen.getByRole` starts matching multiple elements.
afterEach(() => {
  cleanup();
});

// jsdom has no IntersectionObserver. This stand in reports every target as
// on screen right away, so components that wait for it (the dashboard card
// previews, spec 0012 AC-9) render as they would in view. A test that needs
// the off screen case stubs its own with `vi.stubGlobal`.
class OnScreenIntersectionObserver {
  readonly root = null;
  readonly rootMargin = "0px";
  readonly thresholds = [0];
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.callback(
      [{ target, isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
  unobserve() {}
  disconnect() {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}
if (typeof globalThis.IntersectionObserver === "undefined") {
  globalThis.IntersectionObserver =
    OnScreenIntersectionObserver as unknown as typeof IntersectionObserver;
}
