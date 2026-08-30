"use client";

import { createContext, useContext, type ReactNode } from "react";

const ResumeIdContext = createContext<string | undefined>(undefined);

// Epic 7 — lets every save action/query deep in the builder's component
// tree (forms, panels, RecentlyDeletedPanel, ShareDialog, TemplatePicker)
// know which resume document it's operating against without threading a
// `resumeId` prop through every one of them individually — BuilderShell/
// CoverLetterShell provide it once, everything they render reads it via
// useResumeId(). `undefined` (no provider, or an anon-draft session) means
// the legacy single-document behavior every action already had: resolve
// identity from the session/anon-cookie alone, no explicit id needed.
export function ResumeIdProvider({
  resumeId,
  children,
}: {
  resumeId?: string;
  children: ReactNode;
}) {
  return <ResumeIdContext.Provider value={resumeId}>{children}</ResumeIdContext.Provider>;
}

export function useResumeId(): string | undefined {
  return useContext(ResumeIdContext);
}
