"use server";

import { del, put } from "@vercel/blob";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { isTrustedPhotoPathname } from "@/lib/photo/photo-url";
import { processPhoto, UnsupportedPhotoFormatError } from "@/lib/photo/process-photo";
import { consumeRateLimitForCaller, RateLimitedError } from "@/lib/rate-limit";
import { canAttachPhoto, setPhoto } from "@/lib/resume/service";
import { optionalResumeIdSchema } from "@/lib/validations/ids";
import type { PhotoInput } from "@/lib/validations/resume";

// Kept separate from actions/resume.ts — a discrete upload/delete flow
// with its own file-handling concerns, not another section-save action.
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const WRONG_FORMAT_ERROR = "Photos must be a JPEG, PNG, or WebP image.";
const TOO_MANY_REQUESTS = "Too many requests. Try again in a little while.";

// Used for both the photo being replaced (whose pathname comes back out of
// the database, so it is re-checked rather than trusted: before the schema
// was tightened that field accepted any string, and del() on an
// attacker-chosen pathname removes whatever blob it names) and for an
// upload whose database write did not land. Best-effort either way — a
// cleanup failure shouldn't fail the upload or removal itself.
async function deletePhotoBlob(photo: PhotoInput | null) {
  if (!photo) {
    return;
  }
  if (!isTrustedPhotoPathname(photo.pathname)) {
    console.error("Refusing to delete a blob outside the resume-photos namespace");
    return;
  }
  await del(photo.pathname).catch((error: unknown) => console.error(error));
}

export async function uploadPhotoAction(
  formData: FormData,
  resumeId?: string,
): Promise<{ photo: PhotoInput; updatedAt: string | null } | { error: string }> {
  // Parsed before anything reads the database: an action argument is
  // whatever the caller sent, not what the signature says.
  const parsedId = optionalResumeIdSchema.safeParse(resumeId);
  if (!parsedId.success || !z.instanceof(FormData).safeParse(formData).success) {
    return { error: "There's no resume to attach that photo to." };
  }
  const target = parsedId.data;

  // 8MB apiece, resized through sharp and stored in blob storage.
  const limit = await consumeRateLimitForCaller("upload");
  if (!limit.allowed) {
    return { error: "Too many uploads for now. Try again in a little while." };
  }

  const file = formData.get("photo");
  if (!(file instanceof File)) {
    return { error: "No photo file received." };
  }
  // A cheap first pass only: `file.type` is whatever the multipart part
  // declared, so it is the caller's claim about the file. processPhoto
  // checks the actual container below, and that is the real gate.
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return { error: WRONG_FORMAT_ERROR };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { error: "That photo is too large — try one under 8MB." };
  }

  // Authorized before anything is stored. setPhoto enforces this too, but
  // it runs after put(): a caller with no session and no anon-draft
  // cookie, or one naming someone else's resumeId, used to leave a
  // publicly readable object behind on every attempt — referenced by no
  // row, so never cleaned up, up to 20 times an hour per address.
  // It also refuses, by throwing, an anon caller whose upload would start
  // a new draft once the anon draft limit is used up.
  try {
    if (!(await canAttachPhoto(target))) {
      return { error: "There's no resume to attach that photo to." };
    }
  } catch (error) {
    if (error instanceof RateLimitedError) {
      return { error: TOO_MANY_REQUESTS };
    }
    throw error;
  }

  // Holds the blob between its creation and the database write that gives
  // it an owner, so the catch below can undo a half-finished upload.
  let uploaded: PhotoInput | null = null;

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

    uploaded = { url: blob.url, pathname: blob.pathname };
    const { previousPhoto, updatedAt } = await setPhoto(uploaded, target);
    await deletePhotoBlob(previousPhoto);

    return { photo: uploaded, updatedAt };
  } catch (error) {
    console.error(error);
    // Whatever failed, it may have failed after the object was stored and
    // before anything referenced it — a race that deleted the resume
    // between the check above and the write, a database error, a
    // validation throw inside setPhoto. Drop it instead of leaving a
    // permanent orphan. (Nothing is stored yet when processPhoto is the
    // one that threw, and deletePhotoBlob no-ops on null.)
    await deletePhotoBlob(uploaded);
    // The declared MIME type passed but the bytes are some other format —
    // say so, rather than reporting it as a transient failure the caller
    // should retry.
    if (error instanceof UnsupportedPhotoFormatError) {
      return { error: WRONG_FORMAT_ERROR };
    }
    // The anon draft limit filled up between the check above and setPhoto
    // (another tab, the same address); the blob is already deleted.
    if (error instanceof RateLimitedError) {
      return { error: TOO_MANY_REQUESTS };
    }
    return { error: "Couldn't upload that photo. Try again." };
  }
}

export async function removePhotoAction(
  resumeId?: string,
): Promise<{ error: string } | { updatedAt: string | null }> {
  const parsedId = optionalResumeIdSchema.safeParse(resumeId);
  if (!parsedId.success) {
    return { error: "Couldn't remove that photo." };
  }
  try {
    const { previousPhoto, updatedAt } = await setPhoto(null, parsedId.data);
    await deletePhotoBlob(previousPhoto);
    return { updatedAt };
  } catch (error) {
    console.error(error);
    return { error: "Couldn't remove that photo." };
  }
}
