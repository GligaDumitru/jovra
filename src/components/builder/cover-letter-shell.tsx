"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { generateCoverLetterAction } from "@/app/actions/ai";
import { saveCoverLetterAction } from "@/app/actions/resume";
import { type AiError, AiErrorMessage, toAiError } from "@/components/builder/ai-error";
import { ConflictAnnouncer } from "@/components/builder/conflict-announcer";
import { CoverLetterEditor } from "@/components/builder/cover-letter-editor";
import { CoverLetterPreview } from "@/components/builder/cover-letter-preview";
import { LeaveGuardDialog } from "@/components/builder/leave-guard-dialog";
import { ReadyFieldset } from "@/components/builder/ready-fieldset";
import { SectionConflictBanner } from "@/components/builder/section-conflict-banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ExportMessages } from "@/lib/i18n/export-message-keys";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { PAGE_FORMAT_WIDTH_PX } from "@/lib/pdf/page-dimensions";
import { useContainerScale } from "@/lib/pdf/use-container-scale";
import type { DocumentText } from "@/lib/resume/document-text";
import { ResumeIdProvider } from "@/lib/resume/resume-id-context";
import type { CheckedSection, SectionVersions } from "@/lib/resume/section-versions";
import { useAutosave } from "@/lib/resume/use-autosave";
import { useExportDownload } from "@/lib/resume/use-export-download";
import { usePageSaves } from "@/lib/resume/use-page-saves";
import { htmlToPlainText } from "@/lib/rich-text";
import { cn } from "@/lib/utils";
import {
  COVER_LETTER_TONES,
  type CoverLetterInput,
  type CoverLetterTone,
  type LinkEntryInput,
  type PersonalDetailsInput,
} from "@/lib/validations/resume";

const PAGE_SECTIONS: CheckedSection[] = ["coverLetter"];

export function CoverLetterShell({
  resumeId,
  initialCoverLetter,
  personalDetails,
  links,
  initialSectionVersions,
  exportMessages,
  documentText,
}: {
  // Same reasoning as BuilderShell's identical prop — a separate route
  // needs its own ResumeIdProvider rather than inheriting BuilderShell's.
  resumeId?: string;
  initialCoverLetter: CoverLetterInput;
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
  // The counter the letter's first save starts from (spec 0014).
  initialSectionVersions: SectionVersions;
  // The raw `Export` catalog, from getExportMessages() (spec 0006, AC-9).
  exportMessages: ExportMessages;
  // The resume's language and its ResumeDocument text (spec 0013, AC-7).
  documentText: DocumentText;
}) {
  const t = useUiText("Builder");
  const page = useUiText("Builder.coverLetterPage");
  const [coverLetter, setCoverLetter] = useState(initialCoverLetter);

  // Plain local state, not query-param-backed like the resume builder's —
  // no third "Customize" state here and nothing a reload needs to remember.
  const [activeTab, setActiveTab] = useState<"edit" | "preview">("edit");

  // Tiptap is uncontrolled, so pushing AI-generated content into it means
  // forcing a remount rather than a defaultValues change, which it ignores
  // after first mount.
  const [editorKey, setEditorKey] = useState(0);
  const coverLetterSave = useAutosave(
    coverLetter,
    (value, version) => saveCoverLetterAction(value, resumeId, version),
    {
      section: "coverLetter",
      version: initialSectionVersions.coverLetter,
      onLoad: (value) => {
        setCoverLetter(value);
        setEditorKey((key) => key + 1);
      },
    },
  );
  const { conflicts, settleSaves } = usePageSaves({ coverLetter: coverLetterSave }, PAGE_SECTIONS);
  const [jobDescription, setJobDescription] = useState("");
  const [tone, setTone] = useState<CoverLetterTone | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<AiError | null>(null);

  async function handleGenerate() {
    setGenerating(true);
    setGenerateError(null);
    const result = await generateCoverLetterAction(jobDescription, resumeId, tone ?? undefined);
    setGenerating(false);
    const error = toAiError(result);
    if (error) {
      setGenerateError(error);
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
  const { pending: exportPending, exportFile } = useExportDownload(exportMessages, settleSaves);

  // Cover letters have no page-format control — always "a4". Same
  // display-only scale-to-fit as builder-shell.tsx's own preview, using
  // the same PAGE_FORMAT_WIDTH_PX.a4 source of truth as the real PDF export.
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewContentRef = useRef<HTMLDivElement | null>(null);
  const { scale: previewScale, scaledHeight: previewScaledHeight } = useContainerScale(
    previewContainerRef,
    previewContentRef,
    "a4",
  );

  return (
    <ResumeIdProvider resumeId={resumeId}>
      <ConflictAnnouncer conflicts={conflicts} />
      <LeaveGuardDialog active={conflicts.length > 0} />
      {/* Same independent-scroll fix as builder-shell.tsx — lg:flex-none
        is load-bearing there (flex-1's flex-basis:0% would otherwise
        override the explicit height). */}
      <main className="flex flex-1 flex-col gap-8 px-6 py-8 lg:h-[calc(100dvh_-_4rem)] lg:flex-none lg:flex-row lg:gap-12 lg:overflow-hidden">
        {/* Mobile-only mode-switcher, `lg:hidden` since both columns
          already show together at `lg`+. */}
        <div className="-mb-4 flex gap-1 lg:hidden">
          <button
            type="button"
            onClick={() => setActiveTab("edit")}
            // py-3 (44px tap target, matching builder-header-bar.tsx's
            // own mode-switcher fix) + cursor/focus-visible, previously
            // missing on this raw button.
            className={cn(
              "t-body cursor-pointer rounded-md px-3 py-3 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              activeTab === "edit"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("edit")}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("preview")}
            className={cn(
              "t-body cursor-pointer rounded-md px-3 py-3 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              activeTab === "preview"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("preview")}
          </button>
        </div>
        {/* Not tab-gated as a whole (only the form content inside is) —
          Export PDF lives in this column's own footer and must stay
          reachable from the Preview tab too. */}
        {/* The edit column is itself the startup lock (spec 0012, AC-6). */}
        <ReadyFieldset className="flex min-w-0 flex-1 flex-col gap-6 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-2">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-semibold tracking-tight">{t("coverLetter")}</h1>
            <Button
              variant="ghost"
              size="sm"
              nativeButton={false}
              render={<Link href={backHref}>{page("backToResume")}</Link>}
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
                <Label htmlFor="cover-letter-job-description">{page("jobDescriptionLabel")}</Label>
                <Textarea
                  id="cover-letter-job-description"
                  rows={4}
                  value={jobDescription}
                  onChange={(event) => setJobDescription(event.target.value)}
                  placeholder={page("jobDescriptionPlaceholder")}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={generating}
                  onClick={handleGenerate}
                  className="self-start"
                >
                  {generating ? page("generating") : page("generate")}
                </Button>
                {generateError && <AiErrorMessage error={generateError} className="t-caption" />}
              </CardContent>
            </Card>

            {/* A real generation input — handleGenerate threads whichever
              chip is selected into generateCoverLetterAction's prompt.
              Deselecting falls back to no tone instruction. */}
            <div className="flex gap-2">
              {COVER_LETTER_TONES.map((id) => (
                <Chip
                  key={id}
                  type="button"
                  selected={tone === id}
                  onClick={() => setTone((current) => (current === id ? null : id))}
                >
                  {page(`tones.${id}`)}
                </Chip>
              ))}
            </div>

            <div>
              <SectionConflictBanner controls={coverLetterSave} className="mb-4" />
              <CoverLetterEditor
                key={editorKey}
                defaultValues={coverLetter}
                onValuesChange={setCoverLetter}
              />
            </div>
          </div>

          {/* Outside the tab-gated form wrapper above — stays reachable
            regardless of tab. */}
          <div className="flex items-center justify-between">
            <p className="t-label text-muted-foreground">
              {page.plural("wordCount", "count", wordCount)}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={generating}
                onClick={handleGenerate}
              >
                {generating ? page("regenerating") : page("regenerate")}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={exportPending === "pdf"}
                onClick={() => exportFile("pdf", exportHref, "coverLetter")}
              >
                {exportPending === "pdf" ? t("exportingPdf") : t("exportPdf")}
              </Button>
            </div>
          </div>
        </ReadyFieldset>
        <div
          className={cn(
            "min-w-0 flex-1 lg:block lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pl-2",
            activeTab === "preview" ? "block" : "hidden",
          )}
        >
          {/* Same --canvas + .elev-paper treatment as the resume builder's
            preview column. */}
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
                  documentLanguage={documentText.language}
                  documentMessages={documentText.messages}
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
    </ResumeIdProvider>
  );
}
