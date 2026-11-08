"use server";

import { del, put } from "@vercel/blob";
import { randomUUID } from "node:crypto";

import { isTrustedPhotoPathname } from "@/lib/photo/photo-url";
import { processPhoto } from "@/lib/photo/process-photo";
import { consumeRateLimitForCaller } from "@/lib/rate-limit";
import { setPhoto } from "@/lib/resume/service";
import type { PhotoInput } from "@/lib/validations/resume";

// Kept separate from actions/resume.ts — a discrete upload/delete flow
// with its own file-handling concerns, not another section-save action.
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

// The pathname being deleted comes back out of the database, so it is
// re-checked rather than trusted: before the schema was tightened, that
// field accepted any string, and del() on an attacker-chosen pathname
// removes whatever blob it names. Best-effort either way — a cleanup
// failure shouldn't fail the upload or removal itself.
async function deletePreviousBlob(previousPhoto: PhotoInput | null) {
  if (!previousPhoto) {
    return;
  }
  if (!isTrustedPhotoPathname(previousPhoto.pathname)) {
    console.error("Refusing to delete a blob outside the resume-photos namespace");
    return;
  }
  await del(previousPhoto.pathname).catch((error: unknown) => console.error(error));
}

export async function uploadPhotoAction(
  formData: FormData,
  resumeId?: string,
): Promise<{ photo: PhotoInput; updatedAt: string | null } | { error: string }> {
  // 8MB apiece, resized through sharp and stored in blob storage.
  const limit = await consumeRateLimitForCaller("upload");
  if (!limit.allowed) {
    return { error: "Too many uploads for now. Try again in a little while." };
  }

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
    await deletePreviousBlob(previousPhoto);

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
    await deletePreviousBlob(previousPhoto);
    return { updatedAt };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't remove that photo." };
  }
}
