"use client";

import { type ChangeEvent, useRef, useState } from "react";

import { importResumeFromPdfAction } from "@/app/actions/resume-import";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// Resume import (docs/REBUILD_BACKLOG.md Epic 7 Tier 2) — a single file
// pick + confirm step, not a multi-step wizard: there's nothing to review
// before the AI call (nothing is known about the file's contents yet),
// and the real review step is the builder itself once the new resume
// lands there with the extracted data already filled in.
export function ImportResumeDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (id: string) => void;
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
    setImporting(true);
    setError(null);
    const formData = new FormData();
    formData.set("resume", file);
    const result = await importResumeFromPdfAction(formData);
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
          <DialogTitle>Import from PDF</DialogTitle>
        </DialogHeader>
        <p className="t-body text-muted-foreground">
          Upload a resume PDF from anywhere — any template, any site — and we&apos;ll pull the
          content into a new, fully editable resume here.
        </p>
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-6 py-8 text-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
          >
            {file ? "Choose a different PDF" : "Choose PDF"}
          </Button>
          {file && <p className="t-caption text-muted-foreground">{file.name}</p>}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          // <input type="file"> has an implicit ARIA role of "button" —
          // distinct label from the visible "Choose PDF" Button above so
          // the two don't collide for assistive tech or Playwright's
          // strict-mode role/name locator (same reasoning as PhotoField).
          aria-label="Choose resume PDF file"
          accept="application/pdf"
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
