import { beforeEach, describe, expect, it, vi } from "vitest";

// Same reasoning as app/actions/auth.test.ts: "next-auth" itself is mocked
// (its real package pulls in next/server, unimportable outside Next's own
// bundler), and uploadCvAction's `error instanceof AuthError` check needs
// both sides to reference this exact same mocked class.
const AuthError = vi.hoisted(() => class AuthError extends Error {});
vi.mock("next-auth", () => ({ AuthError }));
vi.mock("@/auth", () => ({ signIn: vi.fn() }));
vi.mock("ai", () => ({ generateObject: vi.fn() }));
vi.mock("mammoth", () => ({ default: { extractRawText: vi.fn() } }));
vi.mock("@/lib/ai/client", () => ({ AI_MODEL: "fake-model", isAiConfigured: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/auth/service", () => ({ claimEmail: vi.fn() }));
vi.mock("@/lib/resume/service", () => ({ createResumeFromImport: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  consumeEmailRateLimit: vi.fn(),
  consumeRateLimitForCaller: vi.fn(),
  consumeRateLimitForIp: vi.fn(),
  refundEmailRateLimit: vi.fn(),
}));

import { generateObject } from "ai";
import mammoth from "mammoth";

import { importResumeAction, uploadCvAction } from "@/app/actions/resume-import";
import { signIn } from "@/auth";
import { isAiConfigured } from "@/lib/ai/client";
import { requireUser } from "@/lib/auth/dal";
import { claimEmail } from "@/lib/auth/service";
import {
  consumeEmailRateLimit,
  consumeRateLimitForCaller,
  consumeRateLimitForIp,
} from "@/lib/rate-limit";
import { createResumeFromImport } from "@/lib/resume/service";

function fakePdf({ size = 1000, type = "application/pdf" }: { size?: number; type?: string } = {}) {
  return new File([new Uint8Array(size)], "resume.pdf", { type });
}

function fakeDocx({ size = 1000 }: { size?: number } = {}) {
  return new File([new Uint8Array(size)], "resume.docx", {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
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
  // importResumeAction is the signed-in dashboard path; the one spec that
  // cares about the signed-out case overrides this.
  vi.mocked(requireUser).mockResolvedValue({ id: "u1" } as never);
  // The limiter defaults to "allowed" for every spec that isn't about
  // rate limiting.
  const allowed = { allowed: true, limit: 20, remaining: 19, retryAfterSeconds: 0 };
  vi.mocked(consumeRateLimitForCaller).mockResolvedValue(allowed);
  vi.mocked(consumeRateLimitForIp).mockResolvedValue(allowed);
  vi.mocked(consumeEmailRateLimit).mockResolvedValue(allowed);
});

describe("importResumeAction", () => {
  // Authorization used to happen inside createResumeFromImport, which runs
  // after extraction — so an unauthenticated caller got the model run (and
  // the bill) before the sign-in error came back.
  it("rejects a signed-out caller before reading the file or calling the model", async () => {
    vi.mocked(requireUser).mockResolvedValue(null);

    const result = await importResumeAction(formDataWith("resume", fakePdf()));

    expect(result).toEqual({ error: "Sign in to import a resume." });
    expect(isAiConfigured).not.toHaveBeenCalled();
    expect(generateObject).not.toHaveBeenCalled();
    expect(createResumeFromImport).not.toHaveBeenCalled();
  });

  it("rejects when no file is provided", async () => {
    const result = await importResumeAction(formDataWith("resume", undefined));
    expect(result).toEqual({ error: "No file received." });
    expect(isAiConfigured).not.toHaveBeenCalled();
  });

  it("rejects a legacy .doc file with a specific message", async () => {
    const docFile = new File([new Uint8Array(10)], "resume.doc", { type: "application/msword" });
    const result = await importResumeAction(formDataWith("resume", docFile));
    if (!("error" in result)) throw new Error("expected an error result");
    expect(result.error).toContain(".doc files aren't supported");
    expect(isAiConfigured).not.toHaveBeenCalled();
  });

  it("rejects a file that's neither PDF nor DOCX", async () => {
    const result = await importResumeAction(formDataWith("resume", fakePdf({ type: "image/png" })));
    if (!("error" in result)) throw new Error("expected an error result");
    expect(result.error).toContain("isn't a PDF or DOCX");
    expect(isAiConfigured).not.toHaveBeenCalled();
  });

  it("rejects a file over the 10MB limit", async () => {
    const result = await importResumeAction(
      formDataWith("resume", fakePdf({ size: 11 * 1024 * 1024 })),
    );
    if (!("error" in result)) throw new Error("expected an error result");
    expect(result.error).toContain("too large");
  });

  it("reports when AI features aren't configured", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(false);
    const result = await importResumeAction(formDataWith("resume", fakePdf()));
    if (!("error" in result)) throw new Error("expected an error result");
    expect(result.error).toContain("AI_GATEWAY_API_KEY");
  });

  it("creates a resume from an extracted PDF and revalidates the dashboard", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(generateObject).mockResolvedValue({ object: { personalDetails: {} } } as never);
    vi.mocked(createResumeFromImport).mockResolvedValue("new-id");

    const result = await importResumeAction(formDataWith("resume", fakePdf()));

    expect(result).toEqual({ id: "new-id" });
    const { revalidatePath } = await import("next/cache");
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("extracts a DOCX via mammoth before sending it to the model", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(mammoth.extractRawText).mockResolvedValue({
      value: "Ada Lovelace\nEngineer",
    } as never);
    vi.mocked(generateObject).mockResolvedValue({ object: { personalDetails: {} } } as never);
    vi.mocked(createResumeFromImport).mockResolvedValue("new-id");

    const result = await importResumeAction(formDataWith("resume", fakeDocx()));

    expect(mammoth.extractRawText).toHaveBeenCalled();
    expect(result).toEqual({ id: "new-id" });
  });

  it("returns a friendly error when the AI call fails", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(generateObject).mockRejectedValue(new Error("model unavailable"));

    const result = await importResumeAction(formDataWith("resume", fakePdf()));

    expect(result).toEqual({
      error: "Couldn't read that file. Try again in a moment, or a different file.",
    });
  });
});

function formDataWithEmail(file: File | undefined, email: string | undefined) {
  const fd = new FormData();
  if (file !== undefined) {
    fd.set("resume", file);
  }
  if (email !== undefined) {
    fd.set("email", email);
  }
  return fd;
}

describe("upload rate limiting", () => {
  // uploadCvAction creates the account it would otherwise be keyed on:
  // claim a new email, get a new session, get a fresh per-user budget.
  // Email ownership is never proven, so that loop is free — the address
  // is the one identifier the caller cannot mint.
  it("also charges the upload against the caller's address", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockResolvedValue({ claimed: false, sent: true });

    await uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"));

    expect(consumeRateLimitForIp).toHaveBeenCalledWith("upload");
  });

  it("refuses when the address has no upload budget left, even on a fresh account", async () => {
    vi.mocked(consumeRateLimitForIp).mockResolvedValue({
      allowed: false,
      limit: 20,
      remaining: 0,
      retryAfterSeconds: 900,
    });

    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"));

    expect(result).toEqual({
      error: "Too many uploads for now. Try again in a little while.",
    });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("refuses an over-limit anonymous upload before claiming an email or calling the model", async () => {
    vi.mocked(consumeRateLimitForCaller).mockResolvedValue({
      allowed: false,
      limit: 20,
      remaining: 0,
      retryAfterSeconds: 900,
    });

    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"));

    expect(result).toEqual({
      error: "Too many uploads for now. Try again in a little while.",
    });
    expect(claimEmail).not.toHaveBeenCalled();
    expect(generateObject).not.toHaveBeenCalled();
  });
});

describe("uploadCvAction", () => {
  it("rejects when no file is provided", async () => {
    const result = await uploadCvAction(formDataWithEmail(undefined, "a@b.com"));
    expect(result).toEqual({ error: "No file received." });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("rejects an invalid email before touching the file", async () => {
    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "not-an-email"));
    expect(result).toEqual({ error: "Enter a valid email." });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("rejects a legacy .doc file with a specific message", async () => {
    const docFile = new File([new Uint8Array(10)], "resume.doc", { type: "application/msword" });
    const result = await uploadCvAction(formDataWithEmail(docFile, "a@b.com"));
    if (!("error" in result)) throw new Error("expected an error result");
    expect(result.error).toContain(".doc files aren't supported");
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("rejects a file that's neither PDF nor DOCX", async () => {
    const result = await uploadCvAction(
      formDataWithEmail(new File([new Uint8Array(10)], "x.png", { type: "image/png" }), "a@b.com"),
    );
    if (!("error" in result)) throw new Error("expected an error result");
    expect(result.error).toContain("isn't a PDF or DOCX");
  });

  it("rejects a file over the 10MB limit", async () => {
    const result = await uploadCvAction(
      formDataWithEmail(fakePdf({ size: 11 * 1024 * 1024 }), "a@b.com"),
    );
    if (!("error" in result)) throw new Error("expected an error result");
    expect(result.error).toContain("too large");
  });

  it("reports when AI features aren't configured", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(false);
    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "a@b.com"));
    if (!("error" in result)) throw new Error("expected an error result");
    expect(result.error).toContain("AI_GATEWAY_API_KEY");
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("returns the collision message and never signs in when the email is already claimed", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockResolvedValue({ claimed: false, sent: true });

    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "taken@b.com"));

    expect(result).toEqual({
      error:
        "A user with the email address provided already exists! Go check your email! It has a magic link to sign you in.",
    });
    expect(signIn).not.toHaveBeenCalled();
  });

  it("signs in with the claim token and creates a resume from a PDF on a newly claimed email", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockResolvedValue({
      claimed: true,
      user: { _id: "u1" },
      claimToken: "claim-token",
    } as never);
    vi.mocked(signIn).mockResolvedValue(undefined as never);
    vi.mocked(generateObject).mockResolvedValue({ object: { personalDetails: {} } } as never);
    vi.mocked(createResumeFromImport).mockResolvedValue("new-id");

    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"));

    expect(claimEmail).toHaveBeenCalledWith("new@b.com", "new");
    expect(signIn).toHaveBeenCalledWith("onboarding-claim", {
      token: "claim-token",
      redirect: false,
    });
    // The new session isn't readable until the next request, so the owner
    // has to be handed over rather than looked up.
    expect(createResumeFromImport).toHaveBeenCalledWith(expect.anything(), "u1");
    expect(result).toEqual({ id: "new-id" });
  });

  it("extracts a DOCX via mammoth before sending it to the model", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockResolvedValue({ claimed: true, user: { _id: "u1" } } as never);
    vi.mocked(signIn).mockResolvedValue(undefined as never);
    vi.mocked(mammoth.extractRawText).mockResolvedValue({
      value: "Ada Lovelace\nEngineer",
    } as never);
    vi.mocked(generateObject).mockResolvedValue({ object: { personalDetails: {} } } as never);
    vi.mocked(createResumeFromImport).mockResolvedValue("new-id");

    const result = await uploadCvAction(formDataWithEmail(fakeDocx(), "new@b.com"));

    expect(mammoth.extractRawText).toHaveBeenCalled();
    const call = vi.mocked(generateObject).mock.calls[0][0] as { messages: { content: string }[] };
    expect(call.messages[0].content).toContain("Ada Lovelace");
    expect(result).toEqual({ id: "new-id" });
  });

  it("returns a friendly error when signIn fails after a successful claim", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockResolvedValue({ claimed: true, user: { _id: "u1" } } as never);
    vi.mocked(signIn).mockRejectedValue(new AuthError("CredentialsSignin"));

    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"));

    expect(result).toEqual({ error: "Something went wrong signing you in. Try again." });
  });

  it("returns a friendly error when extraction fails after signing in", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockResolvedValue({ claimed: true, user: { _id: "u1" } } as never);
    vi.mocked(signIn).mockResolvedValue(undefined as never);
    vi.mocked(generateObject).mockRejectedValue(new Error("model unavailable"));

    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"));

    expect(result).toEqual({
      error: "Couldn't read that file. Try again in a moment, or a different file.",
    });
  });
});

// A server action's argument is whatever the caller sent: something that
// is not FormData is refused before the session, the limits or the file
// are touched, instead of throwing on .get().
describe("import action argument parsing", () => {
  it.each([null, { resume: "x" }, "form", 42])(
    "importResumeAction refuses %j without reading the session",
    async (formData) => {
      const result = await importResumeAction(formData as never);
      expect(result).toEqual({ error: "No file received." });
      expect(requireUser).not.toHaveBeenCalled();
    },
  );

  it.each([null, { resume: "x" }, "form", 42])(
    "uploadCvAction refuses %j without spending an upload",
    async (formData) => {
      const result = await uploadCvAction(formData as never);
      expect(result).toEqual({ error: "No file received." });
      expect(consumeRateLimitForCaller).not.toHaveBeenCalled();
      expect(consumeRateLimitForIp).not.toHaveBeenCalled();
    },
  );
});
