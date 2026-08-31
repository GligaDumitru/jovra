"use client";

import { createContext, useContext, useRef, type MutableRefObject, type ReactNode } from "react";

// Stale-write detection (PRD §6.11) — a mutable ref, not React state, is
// the point: builder-shell.tsx runs a dozen independent useAutosave
// instances (one per section) that all need to agree on the *one* shared
// `updatedAt` the whole Resume document actually has (Mongoose bumps it on
// any field change, not per-section), without any of them re-rendering
// when another section's save updates it — same reasoning ResumeIdProvider
// (resume-id-context.tsx) already established for resumeId, just backing a
// value that legitimately changes after every save instead of staying
// fixed for the component's lifetime.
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
// thumbnails, anywhere stale-write detection doesn't apply) — callers treat
// that the same as "no known updatedAt yet," matching every other
// optional-override field in this app.
export function useResumeUpdatedAtRef(): MutableRefObject<string | null> | null {
  return useContext(ResumeUpdatedAtContext);
}
