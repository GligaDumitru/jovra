"use client";

import { useCallback, useSyncExternalStore } from "react";

// The one hard line between the desktop-only two-column builder layout and
// the mobile-native redesign below it — kept in sync with Tailwind's `lg`
// breakpoint (1024px, already load-bearing in builder-shell.tsx's own
// `lg:flex-row` split) rather than a separately-chosen number, so
// "desktop" means the same width everywhere in the app.
//
// `useSyncExternalStore`, not `useState`+`useEffect` — `matchMedia` is a
// genuine external store (the browser's own viewport state), and this is
// exactly the API React ships for subscribing to one: it reads the real
// value synchronously on the client (no extra post-mount render needed
// the way a naive effect-based version would), while `getServerSnapshot`
// keeps the server-rendered HTML at the same `false`/desktop default this
// hook always used, so hydration doesn't paint one frame of "wrong" layout
// before an effect fires — this is the same false-default-then-corrects
// experience next-themes' own `system` theme resolution already gives
// this app (see theme-provider.test.tsx's matchMedia stub comment), just
// via the API React actually built for that exact case.
//
// Use this sparingly, only where a CSS breakpoint genuinely can't express
// the difference (e.g. which primitive a component mounts) — prefer plain
// `lg:hidden` / `hidden lg:flex` for pure layout.
//
// Guards against `window.matchMedia` being unavailable (jsdom doesn't
// implement it unless a test stubs it) so components that call this hook
// don't crash every existing test that renders them without a stub.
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
