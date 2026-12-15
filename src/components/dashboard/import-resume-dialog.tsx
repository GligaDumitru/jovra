"use client";

import { type ChangeEvent, useRef, useState } from "react";

import { importResumeAction } from "@/app/actions/resume-import";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { UPLOAD_MAX_BYTES, type UploadLabels } from "@/lib/validations/upload";

// A single file pick + confirm step, not a wizard — there's nothing to
// review before the AI call; the builder itself is the real review step.
export function ImportResumeDialog({
  open,
  onOpenChange,
  onImported,
  uploadLabels,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (id: string) => void;
  uploadLabels: UploadLabels;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) {
      return;
    }
    setError(null);
    setFile(selected);
  }

  async function handleImport() {
    if (!file) {
      return;
    }
    // Checked here too, so an oversized file never leaves the browser; the
    // server repeats the check.
    if (file.size > UPLOAD_MAX_BYTES) {
      setError(uploadLabels.fileTooLarge);
      return;
    }
    setImporting(true);
    setError(null);
    const formData = new FormData();
    formData.set("resume", file);
    let result: Awaited<ReturnType<typeof importResumeAction>>;
    try {
      result = await importResumeAction(formData);
    } catch {
      // A body over the server's limit, or a network failure: the call
      // throws instead of returning, and the dialog must stay usable.
      setImporting(false);
      setError(uploadLabels.uploadFailed);
      return;
    }
    setImporting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    onImported(result.id);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!importing) {
          if (!next) {
            setFile(null);
            setError(null);
          }
          onOpenChange(next);
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import resume</DialogTitle>
        </DialogHeader>
        <p className="t-body text-muted-foreground">
          Upload a resume PDF or DOCX from anywhere — any template, any site — and we&apos;ll pull
          the content into a new, fully editable resume here.
        </p>
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-6 py-8 text-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
          >
            {file ? "Choose a different file" : "Choose file"}
          </Button>
          {file && <p className="t-caption text-muted-foreground">{file.name}</p>}
          <p className="t-caption text-muted-foreground">{uploadLabels.sizeHint}</p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          // <input type="file"> has an implicit ARIA role of "button" —
          // distinct label so it doesn't collide with the visible one above.
          aria-label="Choose resume file"
          accept="application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="sr-only"
          onChange={handleFileSelected}
        />
        {importing && (
          <p role="status" aria-live="polite" className="t-body text-muted-foreground">
            Reading your resume — this can take a few seconds…
          </p>
        )}
        {error && (
          <p role="alert" aria-live="polite" className="t-body text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={importing}
          >
            Cancel
          </Button>
          <Button type="button" onClick={handleImport} disabled={!file || importing}>
            {importing ? "Importing…" : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
