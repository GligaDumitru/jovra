"use client";

import { createContext, useContext, useRef, type MutableRefObject, type ReactNode } from "react";

// A mutable ref, not React state, is the point: builder-shell.tsx runs a
// dozen independent useAutosave instances that all need to agree on the
// one shared `updatedAt` the Resume document has, without any of them
// re-rendering when another section's save updates it.
const ResumeUpdatedAtContext = createContext<MutableRefObject<string | null> | null>(null);

export function ResumeUpdatedAtProvider({
  initialUpdatedAt,
  children,
}: {
  initialUpdatedAt: string | null;
  children: ReactNode;
}) {
  const ref = useRef(initialUpdatedAt);
  return <ResumeUpdatedAtContext.Provider value={ref}>{children}</ResumeUpdatedAtContext.Provider>;
}

// Returns null when rendered outside a provider (share page, template
// thumbnails) — callers treat that as "no known updatedAt yet."
export function useResumeUpdatedAtRef(): MutableRefObject<string | null> | null {
  return useContext(ResumeUpdatedAtContext);
}
