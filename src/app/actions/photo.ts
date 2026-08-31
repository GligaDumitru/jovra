"use server";

import { del, put } from "@vercel/blob";
import { randomUUID } from "node:crypto";

import { processPhoto } from "@/lib/photo/process-photo";
import { setPhoto } from "@/lib/resume/service";
import type { PhotoInput } from "@/lib/validations/resume";

// Epic 10 — kept separate from actions/resume.ts: this is a discrete
// upload/delete flow with its own file-handling concerns (size/type
// validation, Blob storage, sharp reencoding), not another section-save
// action in that file's existing `(input, resumeId?) => SaveResult` shape.
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function uploadPhotoAction(
  formData: FormData,
  resumeId?: string,
): Promise<{ photo: PhotoInput; updatedAt: string | null } | { error: string }> {
  const file = formData.get("photo");
  if (!(file instanceof File)) {
    return { error: "No photo file received." };
  }
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return { error: "Photos must be a JPEG, PNG, or WebP image." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { error: "That photo is too large — try one under 8MB." };
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const processed = await processPhoto(buffer);

    // addRandomSuffix: false — the uuid in the pathname already guarantees
    // uniqueness, so a second, blob-generated random suffix would just be
    // redundant noise in the stored pathname.
    const blob = await put(`resume-photos/${randomUUID()}.jpg`, processed, {
      access: "public",
      contentType: "image/jpeg",
      addRandomSuffix: false,
    });

    const photo: PhotoInput = { url: blob.url, pathname: blob.pathname };
    const { previousPhoto, updatedAt } = await setPhoto(photo, resumeId);
    // Best-effort: a failure to clean up the old blob shouldn't fail the
    // upload the user is actively waiting on — same "don't block the real
    // outcome on a housekeeping step" reasoning as markResumeExported.
    if (previousPhoto) {
      await del(previousPhoto.pathname).catch((error: unknown) => console.error(error));
    }

    return { photo, updatedAt };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't upload that photo. Try again." };
  }
}

export async function removePhotoAction(
  resumeId?: string,
): Promise<{ error: string } | { updatedAt: string | null }> {
  try {
    const { previousPhoto, updatedAt } = await setPhoto(null, resumeId);
    if (previousPhoto) {
      await del(previousPhoto.pathname).catch((error: unknown) => console.error(error));
    }
    return { updatedAt };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't remove that photo." };
  }
}
