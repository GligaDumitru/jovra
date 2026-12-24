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
import { useUiText } from "@/lib/i18n/ui-text-context";
import { UPLOAD_MAX_BYTES, type UploadLabels } from "@/lib/validations/upload";

// Excludes legacy .doc (application/msword) — uploadCvAction rejects it
// server-side, so offering it here would let a visitor pick it, fill in
// their email, and only then learn it was never going to work.
const ACCEPTED_TYPES =
  "application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// Homepage counterpart to ImportResumeDialog — same shape, but for an
// anonymous visitor: an email field replaces the signed-in session, and
// uploadCvAction claims that email before touching the file.
export function UploadCvDialog({
  open,
  onOpenChange,
  uploadLabels,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  uploadLabels: UploadLabels;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The file picker words match the dashboard import dialog's.
  const t = useUiText("Marketing.upload");
  const picker = useUiText("Dashboard.import");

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
    // Checked here too, so an oversized file never leaves the browser; the
    // server repeats the check.
    if (file.size > UPLOAD_MAX_BYTES) {
      setError(uploadLabels.fileTooLarge);
      return;
    }
    setSubmitting(true);
    setError(null);
    const formData = new FormData();
    formData.set("resume", file);
    formData.set("email", email);
    let result: Awaited<ReturnType<typeof uploadCvAction>>;
    try {
      result = await uploadCvAction(formData);
    } catch {
      // A body over the server's limit, or a network failure: the call
      // throws instead of returning, and the dialog must stay usable.
      setSubmitting(false);
      setError(uploadLabels.uploadFailed);
      return;
    }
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
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>
        <p className="t-body text-muted-foreground">{uploadLabels.fileKindsHint}</p>
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-6 py-8 text-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={submitting}
          >
            {file ? picker("chooseDifferentFile") : picker("chooseFile")}
          </Button>
          {file && <p className="t-caption text-muted-foreground">{file.name}</p>}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          // <input type="file"> has an implicit ARIA role of "button" —
          // distinct label so it doesn't collide with the visible one above.
          aria-label={picker("fileInputLabel")}
          accept={ACCEPTED_TYPES}
          className="sr-only"
          onChange={handleFileSelected}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="upload-cv-email">{t("emailLabel")}</Label>
          <Input
            id="upload-cv-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={submitting}
          />
        </div>
        <p className="t-caption text-muted-foreground">{t("consent")}</p>
        {submitting && (
          <p role="status" aria-live="polite" className="t-body text-muted-foreground">
            {picker("reading")}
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
            {picker("cancel")}
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={!file || !email.trim() || submitting}
          >
            {submitting ? t("improving") : t("improve")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
