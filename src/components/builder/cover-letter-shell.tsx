"use client";

import Link from "next/link";
import { useState } from "react";

import { generateCoverLetterAction } from "@/app/actions/ai";
import { saveCoverLetterAction } from "@/app/actions/resume";
import { AutosaveStatusLabel } from "@/components/builder/autosave-status";
import { CoverLetterEditor } from "@/components/builder/cover-letter-editor";
import { CoverLetterPreview } from "@/components/builder/cover-letter-preview";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAutosave } from "@/lib/resume/use-autosave";
import type {
  CoverLetterInput,
  LinkEntryInput,
  PersonalDetailsInput,
} from "@/lib/validations/resume";

export function CoverLetterShell({
  initialCoverLetter,
  personalDetails,
  links,
}: {
  initialCoverLetter: CoverLetterInput;
  personalDetails: PersonalDetailsInput;
  links: LinkEntryInput[];
}) {
  const [coverLetter, setCoverLetter] = useState(initialCoverLetter);
  const status = useAutosave(coverLetter, saveCoverLetterAction);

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
    const result = await generateCoverLetterAction(jobDescription);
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

  return (
    <main className="flex flex-1 flex-col gap-8 px-6 py-8 lg:flex-row lg:gap-12">
      <div className="flex flex-1 flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Cover letter</h1>
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={<Link href="/builder">Back to resume</Link>}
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
        <AutosaveStatusLabel status={status} />
      </div>
      <div className="flex-1 lg:sticky lg:top-8 lg:self-start">
        <div className="mb-4 flex justify-end">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={
              <a href="/api/resumes/export-cover-letter" download>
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
  );
}
