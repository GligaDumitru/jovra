"use client";

import { useRef, useState } from "react";

import { ResumePager } from "@/components/builder/resume-pager";
import { ResumePreview } from "@/components/builder/resume-preview";
import { PAGE_FORMAT_WIDTH_PX } from "@/lib/pdf/page-dimensions";
import { useContainerScale } from "@/lib/pdf/use-container-scale";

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
  // Real physical page width (page-dimensions.ts), not the arbitrary
  // ~672px design width this used to be — must match the builder's own
  // preview width and the actual PDF export's Puppeteer viewport
  // (render-pdf.ts), or this page's pager shows a different page count
  // than the real export (text wrapping is width-dependent; confirmed
  // directly, not assumed — see that file's own comment).
  const pageFormat = resume.layoutSettings?.pageFormat ?? "a4";
  const maxWidth = PAGE_FORMAT_WIDTH_PX[pageFormat];

  // Same display-only scale-to-fit as builder-shell.tsx's own preview
  // (Phase 2) — this page has the identical "render at the real physical
  // page width, then visually shrink to fit a narrow mobile viewport"
  // requirement (page-count parity with the real PDF export depends on
  // ResumePreview always measuring the untouched physical width, never a
  // squeezed one — see use-container-scale.ts).
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewContentRef = useRef<HTMLDivElement | null>(null);
  const { scale, scaledHeight } = useContainerScale(
    previewContainerRef,
    previewContentRef,
    pageFormat,
  );

  return (
    <div
      ref={previewContainerRef}
      className="elev-2 relative w-full overflow-hidden rounded-canvas"
      style={{ maxWidth, height: scaledHeight ?? undefined }}
    >
      <div
        ref={previewContentRef}
        style={{
          width: maxWidth,
          transform: scale !== 1 ? `scale(${scale})` : undefined,
          transformOrigin: "top left",
        }}
      >
        <ResumePreview {...resume} paginated onPageChange={setPagerInfo} />
        <ResumePager
          page={pagerInfo?.page ?? 0}
          totalPages={pagerInfo?.totalPages ?? 1}
          onNavigate={(page) => pagerInfo?.goToPage(page)}
        />
      </div>
    </div>
  );
}
