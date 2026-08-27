"use client";

import Link from "next/link";
import { useState } from "react";

import { saveCoverLetterAction } from "@/app/actions/resume";
import { AutosaveStatusLabel } from "@/components/builder/autosave-status";
import { CoverLetterEditor } from "@/components/builder/cover-letter-editor";
import { CoverLetterPreview } from "@/components/builder/cover-letter-preview";
import { Button } from "@/components/ui/button";
import { useAutosave } from "@/lib/resume/use-autosave";
import type { CoverLetterInput } from "@/lib/validations/resume";

export function CoverLetterShell({ initialCoverLetter }: { initialCoverLetter: CoverLetterInput }) {
  const [coverLetter, setCoverLetter] = useState(initialCoverLetter);
  const status = useAutosave(coverLetter, saveCoverLetterAction);

  return (
    <main className="flex flex-1 flex-col gap-8 px-6 py-8 lg:flex-row lg:gap-12">
      <div className="flex flex-1 flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Cover letter</h1>
          <Button variant="ghost" size="sm" render={<Link href="/builder">Back to resume</Link>} />
        </div>
        <CoverLetterEditor defaultValues={coverLetter} onValuesChange={setCoverLetter} />
        <AutosaveStatusLabel status={status} />
      </div>
      <div className="flex-1 lg:sticky lg:top-8 lg:self-start">
        <div className="mb-4 flex justify-end">
          <Button
            variant="outline"
            size="sm"
            render={
              <a href="/api/resumes/export-cover-letter" download>
                Export PDF
              </a>
            }
          />
        </div>
        <CoverLetterPreview body={coverLetter.body} templateId={coverLetter.templateId} />
      </div>
    </main>
  );
}
