import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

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

// Spec 0013: a component that reads its text with useUiText renders the real
// English catalog when the test mounts no <UiTextProvider>. Production has no
// such fallback (the hook throws), and a test can mount its own provider, for
// example with French text.
vi.mock("@/lib/i18n/ui-text-context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/i18n/ui-text-context")>();
  const { useContext, useMemo } = await import("react");
  const { UiTextContext } = await import("@/lib/i18n/ui-text-store");
  const { documentText, enUiText } = await import("@/lib/test/translations");
  return {
    ...actual,
    useUiText: (namespace: string) => {
      const value = useContext(UiTextContext) ?? enUiText;
      return useMemo(() => actual.makeUiText(value, namespace), [value, namespace]);
    },
    // Same fallback for the sample previews: the real English document text.
    useSampleDocumentText: () => {
      const value = useContext(UiTextContext);
      return useMemo(
        () =>
          value
            ? { language: value.locale, messages: value.messages.ResumeDocument }
            : documentText("en"),
        [value],
      );
    },
  };
});

// Same English fallback for useAppText (src/lib/i18n/app-text.tsx), the
// shared text of dialogs, toasts and the error pages, when a test mounts no
// <AppTextProvider>.
vi.mock("@/lib/i18n/app-text", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/i18n/app-text")>();
  const { useContext, useMemo } = await import("react");
  const { AppTextContext } = await import("@/lib/i18n/app-text-store");
  const { makeUiText } = await import("@/lib/i18n/ui-text-context");
  const { enUiText } = await import("@/lib/test/translations");
  return {
    ...actual,
    useAppText: (namespace: string) => {
      const value = useContext(AppTextContext)?.value ?? enUiText;
      return useMemo(() => makeUiText(value, namespace), [value, namespace]);
    },
  };
});
