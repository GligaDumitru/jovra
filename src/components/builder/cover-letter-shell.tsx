"use client";

import Link from "next/link";
import { useState } from "react";

import { generateCoverLetterAction } from "@/app/actions/ai";
import { saveCoverLetterAction } from "@/app/actions/resume";
import { CoverLetterEditor } from "@/components/builder/cover-letter-editor";
import { CoverLetterPreview } from "@/components/builder/cover-letter-preview";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ResumeIdProvider } from "@/lib/resume/resume-id-context";
import { useAutosave } from "@/lib/resume/use-autosave";
import type {
  CoverLetterInput,
  LinkEntryInput,
  PersonalDetailsInput,
} from "@/lib/validations/resume";

export function CoverLetterShell({
  resumeId,
  initialCoverLetter,
  personalDetails,
  links,
}: {
  // Epic 7 — see BuilderShell's identical prop for the full reasoning;
  // this page is a separate route/component tree, so it needs its own
  // ResumeIdProvider rather than inheriting BuilderShell's.
  resumeId?: string;
  initialCoverLetter: CoverLetterInput;
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
}) {
  const [coverLetter, setCoverLetter] = useState(initialCoverLetter);
  useAutosave(coverLetter, (value) => saveCoverLetterAction(value, resumeId));

  // Tiptap is uncontrolled (its own internal editor state, not React state),
  // so pushing AI-generated content into it means forcing a remount rather
  // than relying on a defaultValues prop change, which Tiptap ignores after
  // first mount.
  const [editorKey, setEditorKey] = useState(0);
  const [jobDescription, setJobDescription] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  async function handleGenerate() {
    setGenerating(true);
    setGenerateError(null);
    const result = await generateCoverLetterAction(jobDescription, resumeId);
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

  const backHref = resumeId ? `/builder/${resumeId}` : "/builder";
  const exportHref = resumeId
    ? `/api/resumes/export-cover-letter?resumeId=${resumeId}`
    : "/api/resumes/export-cover-letter";

  return (
    <ResumeIdProvider resumeId={resumeId}>
      {/* Same independent-scroll fix as builder-shell.tsx (Epic 16a) — see
      its comments for the full reasoning, including why lg:flex-none is
      load-bearing (flex-1's flex-basis:0% otherwise silently overrides
      the explicit height). */}
      <main className="flex flex-1 flex-col gap-8 px-6 py-8 lg:h-[calc(100dvh_-_4rem)] lg:flex-none lg:flex-row lg:gap-12 lg:overflow-hidden">
        <div className="flex flex-1 flex-col gap-6 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pr-2">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-semibold tracking-tight">Cover letter</h1>
            <Button
              variant="ghost"
              size="sm"
              nativeButton={false}
              render={<Link href={backHref}>Back to resume</Link>}
            />
          </div>

          <Card>
            <CardContent className="flex flex-col gap-2">
              <Label>Generate from a job description</Label>
              <Textarea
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
              {generateError && <p className="text-xs text-destructive">{generateError}</p>}
            </CardContent>
          </Card>

          <CoverLetterEditor
            key={editorKey}
            defaultValues={coverLetter}
            onValuesChange={setCoverLetter}
          />
        </div>
        <div className="flex-1 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pl-2">
          <div className="mb-4 flex justify-end">
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={
                <a href={exportHref} download>
                  Export PDF
                </a>
              }
            />
          </div>
          <div className="rounded-lg border border-border bg-card text-card-foreground shadow-sm">
            <CoverLetterPreview
              personalDetails={personalDetails}
              links={links}
              body={coverLetter.body}
              templateId={coverLetter.templateId}
            />
          </div>
        </div>
      </main>
    </ResumeIdProvider>
  );
}
