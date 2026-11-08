import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@vercel/blob", () => ({ put: vi.fn(), del: vi.fn() }));
vi.mock("@/lib/photo/process-photo", () => ({ processPhoto: vi.fn() }));
vi.mock("@/lib/resume/service", () => ({ setPhoto: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimitForCaller: vi.fn() }));

import { del, put } from "@vercel/blob";

import { removePhotoAction, uploadPhotoAction } from "@/app/actions/photo";
import { processPhoto } from "@/lib/photo/process-photo";
import { consumeRateLimitForCaller } from "@/lib/rate-limit";
import { setPhoto } from "@/lib/resume/service";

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
});

describe("uploadPhotoAction", () => {
  it("rejects when no file is provided", async () => {
    const result = await uploadPhotoAction(formDataWith("photo", undefined));
    expect(result).toEqual({ error: "No photo file received." });
  });

  it("rejects an unsupported mime type", async () => {
    const result = await uploadPhotoAction(formDataWith("photo", fakeFile({ type: "image/gif" })));
    expect(result).toEqual({ error: "Photos must be a JPEG, PNG, or WebP image." });
  });

  it("rejects a file over the size limit", async () => {
    const result = await uploadPhotoAction(
      formDataWith("photo", fakeFile({ size: 9 * 1024 * 1024 })),
    );
    expect(result).toEqual({ error: "That photo is too large — try one under 8MB." });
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

    expect(result).toEqual({ error: "Couldn't upload that photo. Try again." });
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
      error: "Too many uploads for now. Try again in a little while.",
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

    const result = await removePhotoAction("r1");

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

    const result = await removePhotoAction("r1");

    expect(setPhoto).toHaveBeenCalledWith(null, "r1");
    expect(del).toHaveBeenCalledWith("resume-photos/33333333-3333-4333-8333-333333333333.jpg");
    expect(result).toEqual({ updatedAt: "2024-01-01T00:00:00.000Z" });
  });

  it("returns a friendly error if the service throws", async () => {
    vi.mocked(setPhoto).mockRejectedValue(new Error("db down"));
    const result = await removePhotoAction("r1");
    expect(result).toEqual({ error: "Couldn't remove that photo." });
  });
});
