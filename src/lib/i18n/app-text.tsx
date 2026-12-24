"use client";

import { useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

import { AppTextContext } from "./app-text-store";
import type { AppTextNamespace } from "./ui-text";
import { makeUiText, type UiText, type UiTextValue } from "./ui-text-context";

// Spec 0013: text for the pieces every page shares (dialog and toast close
// buttons, the loading label, the mobile tab bar, the error page). The root
// layout sits in the static shell (cacheComponents), so it cannot read the
// locale cookie: it starts with English, and <AppTextSync>, inside the
// layout's own Suspense, swaps in the reader's locale once it streams. Only
// the small namespaces in getAppText (ui-text.ts) ship this way.
//
// The swap goes through an external store, not provider state: a context
// change above the page while its Suspense parts are still hydrating makes
// React render those parts again on the client, and on a slow device the
// server copy stayed in the page next to the new one. useSyncExternalStore
// hydrates every reader with the English server snapshot, then updates it.
let current: UiTextValue | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// The last text the page held, for global-error.tsx: it replaces the root
// layout, so it renders outside every provider.
export function lastAppText(): UiTextValue | null {
  return current;
}

export function AppTextProvider({
  initial,
  children,
}: {
  initial: UiTextValue;
  children: ReactNode;
}) {
  useEffect(() => {
    current ??= initial;
  }, [initial]);
  return <AppTextContext.Provider value={initial}>{children}</AppTextContext.Provider>;
}

export function AppTextSync({ value }: { value: UiTextValue }) {
  useEffect(() => {
    current = value;
    for (const listener of listeners) listener();
  }, [value]);
  return null;
}

export function useAppText(namespace: AppTextNamespace): UiText {
  const initial = useContext(AppTextContext);
  if (!initial) {
    throw new Error("useAppText needs an <AppTextProvider> above it");
  }
  const value = useSyncExternalStore(
    subscribe,
    () => current ?? initial,
    () => initial,
  );
  return useMemo(() => makeUiText(value, namespace), [value, namespace]);
}
