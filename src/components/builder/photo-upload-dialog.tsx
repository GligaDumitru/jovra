"use client";

import { useState } from "react";
import Cropper, { type Area } from "react-easy-crop";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useUiText } from "@/lib/i18n/ui-text-context";
import { getCroppedImageBlob } from "@/lib/photo/crop-image-client";

// Epic 10 — a fixed 1:1 crop (cropShape="round" is just the on-screen
// guide; the underlying crop rectangle is still square either way), since
// every template's avatar slot is circular. sharp re-squares on the
// server regardless (process-photo.ts), so this dialog's real job is
// letting the user choose *which* part of their photo to keep, not
// producing final pixel-perfect output.
export function PhotoUploadDialog({
  imageSrc,
  open,
  onOpenChange,
  onCropped,
  sizeHint,
}: {
  imageSrc: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Resolves with the upload's error message when it fails, so this
  // dialog can show it and stay open. Throwing instead would be
  // indistinguishable from getCroppedImageBlob's own failures below,
  // whose messages are internal and not worth showing anyone.
  onCropped: (blob: Blob) => Promise<string | void>;
  sizeHint: string;
}) {
  const t = useUiText("Builder.photo");
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    if (!croppedAreaPixels) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const blob = await getCroppedImageBlob(imageSrc, croppedAreaPixels);
      const uploadError = await onCropped(blob);
      // A failed upload used to close the dialog exactly as a successful
      // one did, leaving the message behind it in the field — so the photo
      // simply never appeared, with the explanation somewhere the user had
      // stopped looking. Keep the dialog up with its own error instead;
      // the crop is still loaded, so retrying is one click.
      if (uploadError) {
        setError(uploadError);
        return;
      }
      onOpenChange(false);
    } catch {
      setError(t("processFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving) {
          onOpenChange(next);
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("adjust")}</DialogTitle>
        </DialogHeader>
        <div className="relative h-72 w-full overflow-hidden rounded-md bg-muted">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            aspect={1}
            cropShape="round"
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={(_area, areaPixels) => setCroppedAreaPixels(areaPixels)}
          />
        </div>
        <p className="t-caption text-muted-foreground">{sizeHint}</p>
        {error && (
          <p role="alert" aria-live="polite" className="t-body text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button type="button" onClick={handleSave} disabled={saving || !croppedAreaPixels}>
            {saving ? t("saving") : t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
