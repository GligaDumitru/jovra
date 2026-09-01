"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { generateCoverLetterAction } from "@/app/actions/ai";
import { saveCoverLetterAction } from "@/app/actions/resume";
import { CoverLetterEditor } from "@/components/builder/cover-letter-editor";
import { CoverLetterPreview } from "@/components/builder/cover-letter-preview";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PAGE_FORMAT_WIDTH_PX } from "@/lib/pdf/page-dimensions";
import { useContainerScale } from "@/lib/pdf/use-container-scale";
import { ResumeIdProvider } from "@/lib/resume/resume-id-context";
import { ResumeUpdatedAtProvider } from "@/lib/resume/resume-updated-at-context";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useExportDownload } from "@/lib/resume/use-export-download";
import { htmlToPlainText } from "@/lib/rich-text";
import { cn } from "@/lib/utils";
import {
  COVER_LETTER_TONES,
  type CoverLetterInput,
  type CoverLetterTone,
  type LinkEntryInput,
  type PersonalDetailsInput,
} from "@/lib/validations/resume";

// Resume Builder restyle (docs/restyle-backlog.md, Epic 6) — the tone chips
// row is a real generation input (threaded into generateCoverLetterAction's
// system prompt), not decoration. Deselecting (clicking the active chip
// again) falls back to the base prompt with no tone instruction.
const TONE_LABELS: Record<CoverLetterTone, string> = {
  direct: "Direct",
  warm: "Warm",
  formal: "Formal",
  brief: "Brief",
};

export function CoverLetterShell({
  resumeId,
  initialCoverLetter,
  personalDetails,
  links,
  initialUpdatedAt,
}: {
  // Epic 7 — see BuilderShell's identical prop for the full reasoning;
  // this page is a separate route/component tree, so it needs its own
  // ResumeIdProvider rather than inheriting BuilderShell's.
  resumeId?: string;
  initialCoverLetter: CoverLetterInput;
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
  // Stale-write detection (PRD §6.11) — same reasoning as BuilderShell's
  // identical prop; this route needs its own ResumeUpdatedAtProvider too.
  initialUpdatedAt: string | null;
}) {
  const [coverLetter, setCoverLetter] = useState(initialCoverLetter);
  useAutosave(coverLetter, (value, expectedUpdatedAt) =>
    saveCoverLetterAction(value, resumeId, expectedUpdatedAt),
  );

  // Mode-switcher (Phase 2's builder-shell.tsx mirror, Phase 3) — plain
  // local state, not query-param-backed like the resume builder's: there's
  // no "Customize" third state here and no existing URL convention on
  // this route to preserve, so there's nothing a reload/deep-link would
  // need to remember. Below `lg`, exactly one of the two columns below
  // shows at a time; at `lg`+ both always show, unaffected by this.
  const [activeTab, setActiveTab] = useState<"edit" | "preview">("edit");

  // Tiptap is uncontrolled (its own internal editor state, not React state),
  // so pushing AI-generated content into it means forcing a remount rather
  // than relying on a defaultValues prop change, which Tiptap ignores after
  // first mount.
  const [editorKey, setEditorKey] = useState(0);
  const [jobDescription, setJobDescription] = useState("");
  const [tone, setTone] = useState<CoverLetterTone | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  async function handleGenerate() {
    setGenerating(true);
    setGenerateError(null);
    const result = await generateCoverLetterAction(jobDescription, resumeId, tone ?? undefined);
    setGenerating(false);
    if (result.error) {
      setGenerateError(result.error);
      return;
    }
    if (result.data) {
      setCoverLetter((current) => ({ ...current, body: result.data! }));
      setEditorKey((key) => key + 1);
    }
  }

  const wordCount = htmlToPlainText(coverLetter.body).split(/\s+/).filter(Boolean).length;

  const backHref = resumeId ? `/builder/${resumeId}` : "/builder";
  const exportHref = resumeId
    ? `/api/resumes/export-cover-letter?resumeId=${resumeId}`
    : "/api/resumes/export-cover-letter";
  const { pending: exportPending, exportFile } = useExportDownload();

  // Cover letters have no page-format control (render-pdf.ts's own default
  // scope, Epic 8c) — always "a4". Same display-only scale-to-fit as
  // builder-shell.tsx's own preview (see use-container-scale.ts); the
  // wrapper's width is now PAGE_FORMAT_WIDTH_PX.a4 (794px) instead of the
  // old hardcoded 820px literal, aligning this preview with the same
  // canonical physical-page-width source of truth the resume preview and
  // real PDF export already share, rather than a second, slightly
  // different magic number.
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewContentRef = useRef<HTMLDivElement | null>(null);
  const { scale: previewScale, scaledHeight: previewScaledHeight } = useContainerScale(
    previewContainerRef,
    previewContentRef,
    "a4",
  );

  return (
    <ResumeIdProvider resumeId={resumeId}>
      <ResumeUpdatedAtProvider initialUpdatedAt={initialUpdatedAt}>
        {/* Same independent-scroll fix as builder-shell.tsx (Epic 16a) — see
      its comments for the full reasoning, including why lg:flex-none is
      load-bearing (flex-1's flex-basis:0% otherwise silently overrides
      the explicit height). */}
        <main className="flex flex-1 flex-col gap-8 px-6 py-8 lg:h-[calc(100dvh_-_4rem)] lg:flex-none lg:flex-row lg:gap-12 lg:overflow-hidden">
          {/* Mobile-only Edit/Preview mode-switcher — same one-column-at-a-
          time reasoning as builder-shell.tsx's own tabs, `lg:hidden` since
          both columns already show together at `lg`+. */}
          <div className="-mb-4 flex gap-1 lg:hidden">
            <button
              type="button"
              onClick={() => setActiveTab("edit")}
              className={cn(
                "t-body rounded-md px-3 py-1.5 font-medium",
                activeTab === "edit"
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("preview")}
              className={cn(
                "t-body rounded-md px-3 py-1.5 font-medium",
                activeTab === "preview"
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Preview
            </button>
          </div>
          {/* Deliberately NOT tab-gated as a whole (only the form content
          inside is) — Export PDF lives in this column's own footer, and
          hiding the entire column on the Preview tab would make it
          unreachable from there, the exact bug builder-shell.tsx's own
          toolbar hit and fixed (see that file's comment). */}
          <div className="flex min-w-0 flex-1 flex-col gap-6 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-2">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-semibold tracking-tight">Cover letter</h1>
              <Button
                variant="ghost"
                size="sm"
                nativeButton={false}
                render={<Link href={backHref}>Back to resume</Link>}
              />
            </div>
            <div
              className={cn(
                "min-w-0 flex-col gap-6 lg:flex",
                activeTab === "preview" ? "hidden" : "flex",
              )}
            >
              <Card>
                <CardContent className="flex flex-col gap-2">
                  <Label htmlFor="cover-letter-job-description">
                    Generate from a job description
                  </Label>
                  <Textarea
                    id="cover-letter-job-description"
                    rows={4}
                    value={jobDescription}
                    onChange={(event) => setJobDescription(event.target.value)}
                    placeholder="Paste the job description here…"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={generating}
                    onClick={handleGenerate}
                    className="self-start"
                  >
                    {generating ? "Generating…" : "Generate draft"}
                  </Button>
                  {generateError && <p className="t-caption text-destructive">{generateError}</p>}
                </CardContent>
              </Card>

              {/* Tone chips row (docs/restyle-backlog.md, Epic 6) — a real
          generation input, not decoration: clicking a chip toggles it
          selected/deselected, and handleGenerate threads whichever is
          selected into generateCoverLetterAction's system prompt. */}
              <div className="flex gap-2">
                {COVER_LETTER_TONES.map((id) => (
                  <Chip
                    key={id}
                    type="button"
                    selected={tone === id}
                    onClick={() => setTone((current) => (current === id ? null : id))}
                  >
                    {TONE_LABELS[id]}
                  </Chip>
                ))}
              </div>

              <CoverLetterEditor
                key={editorKey}
                defaultValues={coverLetter}
                onValuesChange={setCoverLetter}
              />
            </div>

            {/* Footer per spec: mono draft counter left, Regenerate
          (secondary) + Export PDF (primary) right. Outside the tab-gated
          form wrapper above — stays reachable regardless of tab, same
          reasoning as the wrapper's own comment. */}
            <div className="flex items-center justify-between">
              <p className="t-label text-muted-foreground">{wordCount} words</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={generating}
                  onClick={handleGenerate}
                >
                  {generating ? "Regenerating…" : "Regenerate"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={exportPending === "pdf"}
                  onClick={() =>
                    exportFile("pdf", exportHref, "Couldn't export your cover letter. Try again.")
                  }
                >
                  {exportPending === "pdf" ? "Exporting PDF…" : "Export PDF"}
                </Button>
              </div>
            </div>
          </div>
          <div
            className={cn(
              "min-w-0 flex-1 lg:block lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pl-2",
              activeTab === "preview" ? "block" : "hidden",
            )}
          >
            {/* Same --canvas + .elev-paper treatment as the Resume Builder's
          preview column, for consistency across the two document-editing
          screens. */}
            <div className="rounded-canvas bg-canvas p-4">
              <div
                ref={previewContainerRef}
                className="elev-paper relative mx-auto overflow-hidden rounded-md bg-card text-card-foreground"
                style={{
                  maxWidth: PAGE_FORMAT_WIDTH_PX.a4,
                  height: previewScaledHeight ?? undefined,
                }}
              >
                <div
                  ref={previewContentRef}
                  style={{
                    width: PAGE_FORMAT_WIDTH_PX.a4,
                    transform: previewScale !== 1 ? `scale(${previewScale})` : undefined,
                    transformOrigin: "top left",
                  }}
                >
                  <CoverLetterPreview
                    personalDetails={personalDetails}
                    links={links}
                    body={coverLetter.body}
                    templateId={coverLetter.templateId}
                  />
                </div>
              </div>
            </div>
          </div>
        </main>
      </ResumeUpdatedAtProvider>
    </ResumeIdProvider>
  );
}
