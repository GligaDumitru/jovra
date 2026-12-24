import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@vercel/blob", () => ({ put: vi.fn(), del: vi.fn() }));
// Messages come back as their Uploads key, so a spec names the message it
// expects without depending on the English wording.
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
  getLocale: vi.fn(async () => "en"),
}));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));
// Keeps the real UnsupportedPhotoFormatError — the action branches on
// `instanceof`, so the class has to be the same one it imports.
vi.mock("@/lib/photo/process-photo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/photo/process-photo")>()),
  processPhoto: vi.fn(),
}));
vi.mock("@/lib/resume/service", () => ({
  canAttachPhoto: vi.fn(),
  isPhotoPathnameInUse: vi.fn(),
  setPhoto: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimitForCaller: vi.fn(),
  RateLimitedError: class RateLimitedError extends Error {},
}));

import { del, put } from "@vercel/blob";

import { removePhotoAction, uploadPhotoAction } from "@/app/actions/photo";
import { logSecurityEvent } from "@/lib/auth/security-log";
import { processPhoto, UnsupportedPhotoFormatError } from "@/lib/photo/process-photo";
import { consumeRateLimitForCaller, RateLimitedError } from "@/lib/rate-limit";
import { canAttachPhoto, isPhotoPathnameInUse, setPhoto } from "@/lib/resume/service";
import { UPLOAD_MAX_BYTES } from "@/lib/validations/upload";

function fakeFile({
  type = "image/png",
  size = 1000,
  name = "photo.png",
}: { type?: string; size?: number; name?: string } = {}) {
  const bytes = new Uint8Array(size);
  return new File([bytes], name, { type });
}

function formDataWith(key: string, value: unknown) {
  const fd = new FormData();
  if (value !== undefined) {
    fd.set(key, value as never);
  }
  return fd;
}

beforeEach(() => {
  vi.resetAllMocks();
  // Reset first: the limiter defaults to "allowed" for every spec that
  // isn't about rate limiting.
  vi.mocked(consumeRateLimitForCaller).mockResolvedValue({
    allowed: true,
    limit: 20,
    remaining: 19,
    retryAfterSeconds: 0,
  });
  // del()'s return value is always .catch()'d by the real action code —
  // give it a resolved-by-default Promise so tests that don't care about
  // the delete outcome don't crash on `undefined.catch`.
  vi.mocked(del).mockResolvedValue(undefined as never);
  // Authorized by default; the specs about authorization set their own.
  vi.mocked(canAttachPhoto).mockResolvedValue(true);
  // No other row holds the photo unless a spec says so.
  vi.mocked(isPhotoPathnameInUse).mockResolvedValue(false);
});

describe("uploadPhotoAction", () => {
  it("rejects when no file is provided", async () => {
    const result = await uploadPhotoAction(formDataWith("photo", undefined));
    expect(result).toEqual({ error: "noPhotoFile" });
  });

  it("rejects an unsupported mime type", async () => {
    const result = await uploadPhotoAction(formDataWith("photo", fakeFile({ type: "image/gif" })));
    expect(result).toEqual({ error: "wrongPhotoType" });
  });

  it("rejects a file over the size limit", async () => {
    const result = await uploadPhotoAction(
      formDataWith("photo", fakeFile({ size: UPLOAD_MAX_BYTES + 1 })),
    );
    expect(result).toEqual({ error: "fileTooLarge" });
  });

  it("accepts a photo of exactly the cap", async () => {
    vi.mocked(processPhoto).mockResolvedValue(Buffer.from("x"));
    vi.mocked(put).mockResolvedValue({
      url: "https://x.public.blob.vercel-storage.com/resume-photos/a.jpg",
      pathname: "resume-photos/a.jpg",
    } as never);
    vi.mocked(setPhoto).mockResolvedValue({ previousPhoto: null, updatedAt: null });

    const result = await uploadPhotoAction(
      formDataWith("photo", fakeFile({ size: UPLOAD_MAX_BYTES })),
    );

    expect(result).not.toHaveProperty("error");
  });

  it("accepts jpeg, png, and webp", async () => {
    vi.mocked(processPhoto).mockResolvedValue(Buffer.from("x"));
    vi.mocked(put).mockResolvedValue({
      url: "https://store.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
      pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
    } as never);
    vi.mocked(setPhoto).mockResolvedValue({ previousPhoto: null, updatedAt: null });

    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      const result = await uploadPhotoAction(formDataWith("photo", fakeFile({ type })));
      expect("error" in result).toBe(false);
    }
  });

  it("deletes the previous blob after a successful upload", async () => {
    vi.mocked(processPhoto).mockResolvedValue(Buffer.from("x"));
    vi.mocked(put).mockResolvedValue({
      url: "https://store.public.blob.vercel-storage.com/resume-photos/22222222-2222-4222-8222-222222222222.jpg",
      pathname: "resume-photos/22222222-2222-4222-8222-222222222222.jpg",
    } as never);
    vi.mocked(setPhoto).mockResolvedValue({
      previousPhoto: {
        url: "https://store.public.blob.vercel-storage.com/resume-photos/33333333-3333-4333-8333-333333333333.jpg",
        pathname: "resume-photos/33333333-3333-4333-8333-333333333333.jpg",
      },
      updatedAt: "2024-01-01T00:00:00.000Z",
    });

    const result = await uploadPhotoAction(formDataWith("photo", fakeFile()));

    expect(del).toHaveBeenCalledWith("resume-photos/33333333-3333-4333-8333-333333333333.jpg");
    expect(result).toEqual({
      photo: {
        url: "https://store.public.blob.vercel-storage.com/resume-photos/22222222-2222-4222-8222-222222222222.jpg",
        pathname: "resume-photos/22222222-2222-4222-8222-222222222222.jpg",
      },
      updatedAt: "2024-01-01T00:00:00.000Z",
    });
  });

  it("does not attempt to delete anything on a first-ever upload (no previous photo)", async () => {
    vi.mocked(processPhoto).mockResolvedValue(Buffer.from("x"));
    vi.mocked(put).mockResolvedValue({
      url: "https://store.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
      pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
    } as never);
    vi.mocked(setPhoto).mockResolvedValue({ previousPhoto: null, updatedAt: null });

    await uploadPhotoAction(formDataWith("photo", fakeFile()));

    expect(del).not.toHaveBeenCalled();
  });

  it("returns a friendly error and doesn't throw if processing fails", async () => {
    vi.mocked(processPhoto).mockRejectedValue(new Error("sharp exploded"));

    const result = await uploadPhotoAction(formDataWith("photo", fakeFile()));

    expect(result).toEqual({ error: "uploadFailed" });
  });

  it("still succeeds even if deleting the old blob fails (best-effort cleanup)", async () => {
    vi.mocked(processPhoto).mockResolvedValue(Buffer.from("x"));
    vi.mocked(put).mockResolvedValue({
      url: "https://store.public.blob.vercel-storage.com/resume-photos/22222222-2222-4222-8222-222222222222.jpg",
      pathname: "resume-photos/22222222-2222-4222-8222-222222222222.jpg",
    } as never);
    vi.mocked(setPhoto).mockResolvedValue({
      previousPhoto: {
        url: "https://store.public.blob.vercel-storage.com/resume-photos/33333333-3333-4333-8333-333333333333.jpg",
        pathname: "resume-photos/33333333-3333-4333-8333-333333333333.jpg",
      },
      updatedAt: "2024-01-01T00:00:00.000Z",
    });
    vi.mocked(del).mockRejectedValue(new Error("blob delete failed"));

    const result = await uploadPhotoAction(formDataWith("photo", fakeFile()));

    expect("error" in result).toBe(false);
  });
});

describe("photo upload rate limiting", () => {
  it("refuses an over-limit upload before processing or storing the file", async () => {
    vi.mocked(consumeRateLimitForCaller).mockResolvedValue({
      allowed: false,
      limit: 20,
      remaining: 0,
      retryAfterSeconds: 900,
    });

    const result = await uploadPhotoAction(formDataWith("photo", fakeFile()));

    expect(result).toEqual({
      error: "tooManyUploads",
    });
    expect(processPhoto).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });
});

describe("removePhotoAction", () => {
  // The pathname handed to del() comes back out of the database, where a
  // crafted value could have been stored before the schema was tightened.
  it("refuses to delete a blob outside the resume-photos namespace", async () => {
    vi.mocked(setPhoto).mockResolvedValue({
      previousPhoto: {
        url: "https://store.public.blob.vercel-storage.com/resume-photos/33333333-3333-4333-8333-333333333333.jpg",
        pathname: "../../someone-elses-blob.jpg",
      },
      updatedAt: "2024-01-01T00:00:00.000Z",
    });

    const result = await removePhotoAction("6740000000000000000000a1");

    expect(del).not.toHaveBeenCalled();
    // The user's own removal still succeeds — only the stray delete is skipped.
    expect(result).toEqual({ updatedAt: "2024-01-01T00:00:00.000Z" });
  });

  it("clears the photo and deletes the old blob", async () => {
    vi.mocked(setPhoto).mockResolvedValue({
      previousPhoto: {
        url: "https://store.public.blob.vercel-storage.com/resume-photos/33333333-3333-4333-8333-333333333333.jpg",
        pathname: "resume-photos/33333333-3333-4333-8333-333333333333.jpg",
      },
      updatedAt: "2024-01-01T00:00:00.000Z",
    });

    const result = await removePhotoAction("6740000000000000000000a1");

    expect(setPhoto).toHaveBeenCalledWith(null, "en", "6740000000000000000000a1");
    expect(del).toHaveBeenCalledWith("resume-photos/33333333-3333-4333-8333-333333333333.jpg");
    expect(result).toEqual({ updatedAt: "2024-01-01T00:00:00.000Z" });
  });

  it("returns a friendly error if the service throws", async () => {
    vi.mocked(setPhoto).mockRejectedValue(new Error("db down"));
    const result = await removePhotoAction("6740000000000000000000a1");
    expect(result).toEqual({ error: "removeFailed" });
  });
});

// The object used to be written to public blob storage before anything
// checked whether the caller had a resume to attach it to. setPhoto throws
// on both failures, but by then the object is public, permanent and
// referenced by no row, so nothing ever cleans it up.
describe("photo upload authorization ordering", () => {
  it("refuses a caller with nothing to attach a photo to, before storing anything", async () => {
    vi.mocked(canAttachPhoto).mockResolvedValue(false);

    const result = await uploadPhotoAction(formDataWith("photo", fakeFile()));

    expect(result).toEqual({ error: "noResume" });
    expect(processPhoto).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
    expect(setPhoto).not.toHaveBeenCalled();
  });

  it("passes the resumeId through, so ownership is checked against the right resume", async () => {
    vi.mocked(canAttachPhoto).mockResolvedValue(false);

    await uploadPhotoAction(formDataWith("photo", fakeFile()), "6740000000000000000000a1");

    expect(canAttachPhoto).toHaveBeenCalledWith("6740000000000000000000a1");
  });

  // The check closes the common case; a resume deleted in the window
  // between it and the write still leaves an object with no owner.
  it("deletes the new blob when the database write fails after it was stored", async () => {
    vi.mocked(processPhoto).mockResolvedValue(Buffer.from("jpeg"));
    vi.mocked(put).mockResolvedValue({
      url: "https://store.public.blob.vercel-storage.com/resume-photos/new.jpg",
      pathname: "resume-photos/11111111-1111-1111-1111-111111111111.jpg",
    } as never);
    vi.mocked(setPhoto).mockRejectedValue(new Error("No resume to attach a photo to yet"));

    const result = await uploadPhotoAction(
      formDataWith("photo", fakeFile()),
      "6740000000000000000000a1",
    );

    expect(result).toEqual({ error: "uploadFailed" });
    expect(del).toHaveBeenCalledWith("resume-photos/11111111-1111-1111-1111-111111111111.jpg");
  });

  it("has nothing to delete when the failure happens before the upload", async () => {
    vi.mocked(processPhoto).mockRejectedValue(new Error("not an image"));

    const result = await uploadPhotoAction(formDataWith("photo", fakeFile()));

    expect(result).toEqual({ error: "uploadFailed" });
    expect(put).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });

  // Same guard the replace path uses: the cleanup is a del() call, and
  // del() on an arbitrary pathname removes whatever blob it names.
  it("refuses to clean up a blob outside the resume-photos namespace", async () => {
    vi.mocked(processPhoto).mockResolvedValue(Buffer.from("jpeg"));
    vi.mocked(put).mockResolvedValue({
      url: "https://store.public.blob.vercel-storage.com/evil.jpg",
      pathname: "../secrets/key.txt",
    } as never);
    vi.mocked(setPhoto).mockRejectedValue(new Error("nope"));

    await uploadPhotoAction(formDataWith("photo", fakeFile()));

    expect(del).not.toHaveBeenCalled();
  });
});

// The declared MIME type is the caller's claim about the bytes; the
// container check inside processPhoto is what actually decides.
// Spec 0003 AC-7: an anon upload that would start a new draft past the
// anon draft limit is refused, and leaves no blob behind.
describe("anon draft limit", () => {
  it("refuses before anything is stored when the check says the limit is used up", async () => {
    vi.mocked(canAttachPhoto).mockRejectedValue(new RateLimitedError("anon-draft"));

    const result = await uploadPhotoAction(formDataWith("photo", fakeFile()));

    expect(result).toEqual({ error: "tooManyRequests" });
    expect(processPhoto).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it("deletes the stored blob when setPhoto is refused after the upload", async () => {
    vi.mocked(processPhoto).mockResolvedValue(Buffer.from("jpeg"));
    vi.mocked(put).mockResolvedValue({
      url: "https://store.public.blob.vercel-storage.com/resume-photos/new.jpg",
      pathname: "resume-photos/11111111-1111-1111-1111-111111111111.jpg",
    } as never);
    vi.mocked(setPhoto).mockRejectedValue(new RateLimitedError("anon-draft"));

    const result = await uploadPhotoAction(formDataWith("photo", fakeFile()));

    expect(result).toEqual({ error: "tooManyRequests" });
    expect(del).toHaveBeenCalledWith("resume-photos/11111111-1111-1111-1111-111111111111.jpg");
  });

  it("still lets any other failure of the check surface", async () => {
    vi.mocked(canAttachPhoto).mockRejectedValue(new Error("db down"));

    await expect(uploadPhotoAction(formDataWith("photo", fakeFile()))).rejects.toThrow("db down");
    expect(put).not.toHaveBeenCalled();
  });
});

describe("photo upload format reporting", () => {
  it("reports a wrong container as a format problem, not a transient failure", async () => {
    vi.mocked(processPhoto).mockRejectedValue(new UnsupportedPhotoFormatError("svg"));

    const result = await uploadPhotoAction(formDataWith("photo", fakeFile({ type: "image/png" })));

    expect(result).toEqual({ error: "wrongPhotoType" });
    expect(put).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "upload_rejected",
      kind: "photo",
      reason: "signature",
      action: "uploadPhotoAction",
    });
  });

  it("still reports an ordinary processing failure as retryable", async () => {
    vi.mocked(processPhoto).mockRejectedValue(new Error("libvips fell over"));

    const result = await uploadPhotoAction(formDataWith("photo", fakeFile()));

    expect(result).toEqual({ error: "uploadFailed" });
  });
});

describe("hostile arguments", () => {
  it("refuses an operator object as the resumeId before any rate limit or storage", async () => {
    const result = await uploadPhotoAction(formDataWith("photo", fakeFile()), {
      $ne: null,
    } as never);

    expect(result).toEqual({ error: "noResume" });
    expect(consumeRateLimitForCaller).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it("refuses something that is not FormData", async () => {
    const result = await uploadPhotoAction({ get: () => fakeFile() } as never);

    expect(result).toEqual({ error: "noResume" });
    expect(consumeRateLimitForCaller).not.toHaveBeenCalled();
  });

  it("refuses a hostile resumeId on removal without touching the resume", async () => {
    expect(await removePhotoAction({ $ne: null } as never)).toEqual({
      error: "removeFailed",
    });
    expect(setPhoto).not.toHaveBeenCalled();
  });
});

// Spec 0005, AC-10: a duplicated resume shares its source's blob, so the
// blob goes only when no row holds its pathname any more.
describe("photo blob ownership", () => {
  const OLD = {
    url: "https://x.public.blob.vercel-storage.com/resume-photos/11111111-1111-4111-8111-111111111111.jpg",
    pathname: "resume-photos/11111111-1111-4111-8111-111111111111.jpg",
  };

  it("keeps the old blob when another row still uses it", async () => {
    vi.mocked(setPhoto).mockResolvedValue({ previousPhoto: OLD, updatedAt: null });
    vi.mocked(isPhotoPathnameInUse).mockResolvedValue(true);

    const result = await removePhotoAction("6740000000000000000000a1");

    expect(result).toEqual({ updatedAt: null });
    expect(isPhotoPathnameInUse).toHaveBeenCalledWith(OLD.pathname);
    expect(del).not.toHaveBeenCalled();
  });

  it("checks after setPhoto has written", async () => {
    vi.mocked(setPhoto).mockResolvedValue({ previousPhoto: OLD, updatedAt: null });

    await removePhotoAction("6740000000000000000000a1");

    const writeOrder = vi.mocked(setPhoto).mock.invocationCallOrder[0];
    const checkOrder = vi.mocked(isPhotoPathnameInUse).mock.invocationCallOrder[0];
    expect(writeOrder).toBeLessThan(checkOrder);
    expect(del).toHaveBeenCalledWith(OLD.pathname);
  });

  it("keeps the blob, and still succeeds, when the check itself fails", async () => {
    vi.mocked(setPhoto).mockResolvedValue({ previousPhoto: OLD, updatedAt: null });
    vi.mocked(isPhotoPathnameInUse).mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await removePhotoAction("6740000000000000000000a1");

    expect(result).toEqual({ updatedAt: null });
    expect(del).not.toHaveBeenCalled();
  });
});
