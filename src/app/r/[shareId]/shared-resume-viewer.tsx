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

// Client wrapper so the public share page offers the same page-by-page
// browsing as the builder's live preview; page.tsx just resolves the data.
export function SharedResumeViewer(resume: ResumeData) {
  const [pagerInfo, setPagerInfo] = useState<{
    page: number;
    totalPages: number;
    goToPage: (page: number) => void;
  } | null>(null);
  // Real physical page width — must match the builder's preview and the
  // PDF export's Puppeteer viewport, or this page's pager shows a
  // different page count than the real export (text wrapping is
  // width-dependent).
  const pageFormat = resume.layoutSettings?.pageFormat ?? "a4";
  const maxWidth = PAGE_FORMAT_WIDTH_PX[pageFormat];

  // Same display-only scale-to-fit as builder-shell.tsx's preview: render
  // at the real physical width, then visually shrink for mobile, so
  // ResumePreview's own pagination always measures the untouched width.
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
