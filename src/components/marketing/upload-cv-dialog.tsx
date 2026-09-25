"use client";

import { useRouter } from "next/navigation";
import { type ChangeEvent, useRef, useState } from "react";

import { uploadCvAction } from "@/app/actions/resume-import";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ACCEPTED_TYPES =
  "application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// Homepage counterpart to ImportResumeDialog (dashboard/import-resume-
// dialog.tsx) — same file-pick-and-confirm shape, but for an anonymous
// visitor: an email field replaces the implicit signed-in session, and
// submitting calls uploadCvAction (actions/resume-import.ts), which claims
// that email before touching the file at all.
export function UploadCvDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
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

  async function handleSubmit() {
    if (!file) {
      return;
    }
    setSubmitting(true);
    setError(null);
    const formData = new FormData();
    formData.set("resume", file);
    formData.set("email", email);
    const result = await uploadCvAction(formData);
    setSubmitting(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    router.push(`/builder/${result.id}`);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (submitting) {
          return;
        }
        if (!next) {
          setFile(null);
          setEmail("");
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload resume</DialogTitle>
        </DialogHeader>
        <p className="t-body text-muted-foreground">DOC, DOCX, or PDF (max 10MB)</p>
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-6 py-8 text-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={submitting}
          >
            {file ? "Choose a different file" : "Choose file"}
          </Button>
          {file && <p className="t-caption text-muted-foreground">{file.name}</p>}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          // <input type="file"> has an implicit ARIA role of "button" —
          // distinct label from the visible "Choose file" Button above so
          // the two don't collide for assistive tech or Playwright's
          // strict-mode role/name locator (same reasoning as PhotoField).
          aria-label="Choose resume file"
          accept={ACCEPTED_TYPES}
          className="sr-only"
          onChange={handleFileSelected}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="upload-cv-email">Please share your email address to continue</Label>
          <Input
            id="upload-cv-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={submitting}
          />
        </div>
        <p className="t-caption text-muted-foreground">
          By sharing your email you agree with our Terms of Use and Privacy Policy.
        </p>
        {submitting && (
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
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={!file || !email.trim() || submitting}
          >
            {submitting ? "Improving your resume…" : "Improve my resume"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
