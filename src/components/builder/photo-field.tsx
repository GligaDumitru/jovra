"use client";

import { type ChangeEvent, useRef, useState } from "react";

import { removePhotoAction, uploadPhotoAction } from "@/app/actions/photo";
import { PhotoUploadDialog } from "@/components/builder/photo-upload-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useResumeId } from "@/lib/resume/resume-id-context";
import { useResumeUpdatedAtRef } from "@/lib/resume/resume-updated-at-context";
import type { PhotoInput } from "@/lib/validations/resume";

// Epic 10 — deliberately NOT part of the regular debounced-autosave
// personal-details flow (savePersonalDetailsAction): upload/remove persist
// immediately via their own dedicated Server Actions (uploadPhotoAction/
// removePhotoAction, same "direct per-click save" pattern as accentColor/
// templateId), so a slow debounce can never leave the DB pointing at a
// blob that isn't actually there. `onChange` here only updates the parent
// form's local state, for the live preview — the DB write already
// happened by the time it's called.
export function PhotoField({
  value,
  onChange,
}: {
  value: PhotoInput;
  onChange: (photo: PhotoInput) => void;
}) {
  const resumeId = useResumeId();
  // Bypasses the debounced-autosave/useAutosave path entirely (see this
  // component's own top comment), so it has to update the shared
  // stale-write ref itself — see resume-updated-at-context.tsx.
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

  async function handleCropped(blob: Blob) {
    const formData = new FormData();
    formData.set("photo", blob, "photo.jpg");
    const result = await uploadPhotoAction(formData, resumeId);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    if (updatedAtRef && result.updatedAt) {
      updatedAtRef.current = result.updatedAt;
    }
    onChange(result.photo);
  }

  async function handleRemove() {
    setRemoving(true);
    setError(null);
    const result = await removePhotoAction(resumeId);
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
      <Label>Photo</Label>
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
            {value?.url ? "Change photo" : "Upload photo"}
          </Button>
          {value?.url && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRemove}
              disabled={removing}
            >
              {removing ? "Removing…" : "Remove"}
            </Button>
          )}
        </div>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        // Distinct from the visible "Upload photo"/"Change photo" Button
        // text — an <input type="file"> has an implicit ARIA role of
        // "button", so reusing that exact label collided with the real
        // button (two identically-named buttons, ambiguous to a screen
        // reader and to Playwright's own strict-mode role/name locator).
        aria-label="Choose photo file"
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
        />
      )}
    </div>
  );
}
