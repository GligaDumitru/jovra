"use client";

import { type ChangeEvent, useRef, useState } from "react";

import { removePhotoAction, uploadPhotoAction } from "@/app/actions/photo";
import { PhotoUploadDialog } from "@/components/builder/photo-upload-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useResumeUpdatedAtRef } from "@/lib/resume/resume-updated-at-context";
import type { PhotoInput } from "@/lib/validations/resume";
import { UPLOAD_MAX_BYTES, type UploadLabels } from "@/lib/validations/upload";

// Not part of the debounced-autosave flow: upload/remove persist
// immediately via their own Server Actions, so a slow debounce can never
// leave the DB pointing at a blob that isn't there. `onChange` only
// updates local state for the live preview — the DB write already happened.
export function PhotoField({
  value,
  onChange,
  uploadLabels,
}: {
  value: PhotoInput;
  onChange: (photo: PhotoInput) => void;
  uploadLabels: UploadLabels;
}) {
  const t = useUiText("Builder.photo");
  const resumeId = useResumeId();
  // Bypasses useAutosave, so it updates the shared stale-write ref itself.
  const updatedAtRef = useResumeUpdatedAtRef();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedImageSrc, setSelectedImageSrc] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    setError(null);
    setSelectedImageSrc(URL.createObjectURL(file));
  }

  // Returns the message rather than setting it here: the dialog is still
  // open at this point and is where the user is looking, so it shows the
  // failure and stays put. `error` below is still this component's own,
  // for the remove path, which has no dialog of its own.
  async function handleCropped(blob: Blob): Promise<string | void> {
    // The cropped blob is what gets sent, so that is what is checked; the
    // server repeats the check.
    if (blob.size > UPLOAD_MAX_BYTES) {
      return uploadLabels.fileTooLarge;
    }
    const formData = new FormData();
    formData.set("photo", blob, "photo.jpg");
    let result: Awaited<ReturnType<typeof uploadPhotoAction>>;
    try {
      result = await uploadPhotoAction(formData, resumeId);
    } catch {
      // A body over the server's limit, or a network failure.
      return uploadLabels.uploadFailed;
    }
    if ("error" in result) {
      return result.error;
    }
    if (updatedAtRef && result.updatedAt) {
      updatedAtRef.current = result.updatedAt;
    }
    onChange(result.photo);
  }

  async function handleRemove() {
    setRemoving(true);
    setError(null);
    let result: Awaited<ReturnType<typeof removePhotoAction>>;
    try {
      result = await removePhotoAction(resumeId);
    } catch {
      setRemoving(false);
      setError(uploadLabels.removeFailed);
      return;
    }
    setRemoving(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    if (updatedAtRef && result.updatedAt) {
      updatedAtRef.current = result.updatedAt;
    }
    onChange(null);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label>{t("label")}</Label>
      <div className="flex items-center gap-3">
        {value?.url ? (
          // A small builder-only thumbnail preview, not worth next/image's
          // loader setup for one fixed-size circle.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={value.url}
            alt=""
            width={64}
            height={64}
            className="h-16 w-16 rounded-full border border-border object-cover"
          />
        ) : (
          <div className="h-16 w-16 rounded-full border border-dashed border-border" />
        )}
        <div className="flex flex-col gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            {value?.url ? t("change") : t("upload")}
          </Button>
          {value?.url && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRemove}
              disabled={removing}
            >
              {removing ? t("removing") : t("remove")}
            </Button>
          )}
        </div>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        // Distinct from the visible Button text — <input type="file"> has
        // an implicit ARIA role of "button", so the same label would
        // collide with the real button.
        aria-label={t("chooseFile")}
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={handleFileSelected}
      />
      {error && (
        <p role="alert" aria-live="polite" className="t-caption text-destructive">
          {error}
        </p>
      )}
      {selectedImageSrc && (
        <PhotoUploadDialog
          imageSrc={selectedImageSrc}
          open
          onOpenChange={(open) => {
            if (!open) {
              URL.revokeObjectURL(selectedImageSrc);
              setSelectedImageSrc(null);
            }
          }}
          onCropped={handleCropped}
          sizeHint={uploadLabels.sizeHint}
        />
      )}
    </div>
  );
}
