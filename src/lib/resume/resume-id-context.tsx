"use client";

import { createContext, useContext, type ReactNode } from "react";

const ResumeIdContext = createContext<string | undefined>(undefined);

// Lets every save action/query deep in the builder's tree know which
// resume document it's operating against without threading a `resumeId`
// prop through every component individually. `undefined` (no provider,
// or an anon-draft session) means the legacy single-document behavior:
// resolve identity from the session/anon-cookie alone.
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
