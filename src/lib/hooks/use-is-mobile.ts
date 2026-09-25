"use client";

import { useCallback, useSyncExternalStore } from "react";

// Kept in sync with Tailwind's `lg` breakpoint (1024px), already
// load-bearing elsewhere, so "desktop" means the same width everywhere.
//
// `useSyncExternalStore`, not `useState`+`useEffect` — `matchMedia` is a
// genuine external store, so this reads the real value synchronously on
// the client while `getServerSnapshot` keeps SSR at the same
// `false`/desktop default, avoiding a wrong-layout hydration flash.
//
// Use sparingly, only where a CSS breakpoint genuinely can't express the
// difference — prefer plain `lg:hidden` / `hidden lg:flex` otherwise.
//
// Guards against `window.matchMedia` being unavailable (jsdom doesn't
// implement it unless a test stubs it).
function getQuery(breakpointPx: number): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return null;
  }
  return window.matchMedia(`(max-width: ${breakpointPx - 1}px)`);
}

function getServerSnapshot(): boolean {
  return false;
}

export function useIsMobile(breakpointPx = 1024): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const query = getQuery(breakpointPx);
      if (!query) {
        return () => {};
      }
      query.addEventListener("change", onStoreChange);
      return () => query.removeEventListener("change", onStoreChange);
    },
    [breakpointPx],
  );

  const getSnapshot = useCallback(() => getQuery(breakpointPx)?.matches ?? false, [breakpointPx]);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
