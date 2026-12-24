"use client";

import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { AppTextContext } from "./app-text-store";
import type { AppTextNamespace } from "./ui-text";
import { makeUiText, type UiText, type UiTextValue } from "./ui-text-context";

// Spec 0013: text for the pieces every page shares (dialog and toast close
// buttons, the loading label, the mobile tab bar, the error page). The root
// layout sits in the static shell (cacheComponents), so it cannot read the
// locale cookie: it starts the provider with English, and <AppTextSync>,
// inside the layout's own Suspense, swaps in the reader's locale once it
// streams. Only the small namespaces in getAppText (ui-text.ts) ship this way.

// The last text a provider held, for global-error.tsx: it replaces the root
// layout, so it renders outside every provider.
let lastValue: UiTextValue | null = null;

export function lastAppText(): UiTextValue | null {
  return lastValue;
}

export function AppTextProvider({
  initial,
  children,
}: {
  initial: UiTextValue;
  children: ReactNode;
}) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    lastValue = value;
  }, [value]);
  const state = useMemo(() => ({ value, setValue }), [value]);
  return <AppTextContext.Provider value={state}>{children}</AppTextContext.Provider>;
}

export function AppTextSync({ value }: { value: UiTextValue }) {
  const setValue = useContext(AppTextContext)?.setValue;
  useEffect(() => {
    setValue?.(value);
  }, [setValue, value]);
  return null;
}

export function useAppText(namespace: AppTextNamespace): UiText {
  const value = useContext(AppTextContext)?.value;
  if (!value) {
    throw new Error("useAppText needs an <AppTextProvider> above it");
  }
  return useMemo(() => makeUiText(value, namespace), [value, namespace]);
}
