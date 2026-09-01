"use client";

import { useState } from "react";

import { ResumePager } from "@/components/builder/resume-pager";
import { ResumePreview } from "@/components/builder/resume-preview";

type ResumeData = Omit<
  React.ComponentProps<typeof ResumePreview>,
  "paginated" | "onPageChange" | "onFitChange"
>;

// Client wrapper so the public share page can offer the same true
// page-by-page browsing as the builder's own live preview (paginated/
// onPageChange + ResumePager, mirroring builder-shell.tsx) — the server
// component in page.tsx only resolves the resume data and hands it here.
export function SharedResumeViewer(resume: ResumeData) {
  const [pagerInfo, setPagerInfo] = useState<{
    page: number;
    totalPages: number;
    goToPage: (page: number) => void;
  } | null>(null);

  return (
    <div className="elev-2 relative w-full max-w-2xl overflow-hidden rounded-canvas">
      <ResumePreview {...resume} paginated onPageChange={setPagerInfo} />
      <ResumePager
        page={pagerInfo?.page ?? 0}
        totalPages={pagerInfo?.totalPages ?? 1}
        onNavigate={(page) => pagerInfo?.goToPage(page)}
      />
    </div>
  );
}
