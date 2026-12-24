import { beforeEach, describe, expect, it, vi } from "vitest";

// Same reasoning as app/actions/auth.test.ts: "next-auth" itself is mocked
// (its real package pulls in next/server, unimportable outside Next's own
// bundler), and uploadCvAction's `error instanceof AuthError` check needs
// both sides to reference this exact same mocked class.
const AuthError = vi.hoisted(() => class AuthError extends Error {});
vi.mock("next-auth", () => ({ AuthError }));
vi.mock("@/auth", () => ({ signIn: vi.fn() }));
// The real "ai" module is kept for APICallError (classifyAiError reads it).
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateObject: vi.fn(),
}));
vi.mock("mammoth", () => ({ default: { extractRawText: vi.fn() } }));
vi.mock("@/lib/ai/client", () => ({ AI_MODEL: "fake-model", isAiConfigured: vi.fn() }));
vi.mock("@/lib/ai/charge", () => ({ chargeAi: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/auth/service", () => ({ claimEmail: vi.fn() }));
vi.mock("@/lib/resume/service", () => ({ createResumeFromImport: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// Messages come back as their Uploads key, so a spec names the message it
// expects without depending on the English wording.
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
  getLocale: vi.fn(async () => "en"),
}));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));
// The zip reader has its own tests (src/lib/import/docx-check.test.ts);
// here it passes unless a spec says otherwise.
vi.mock("@/lib/import/docx-check", () => ({ inspectDocx: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  consumeEmailRateLimit: vi.fn(),
  consumeRateLimitForCaller: vi.fn(),
  consumeRateLimitForIp: vi.fn(),
  refundEmailRateLimit: vi.fn(),
}));

import { APICallError, generateObject } from "ai";
import mammoth from "mammoth";

import { importResumeAction, uploadCvAction } from "@/app/actions/resume-import";
import { signIn } from "@/auth";
import { chargeAi } from "@/lib/ai/charge";
import { isAiConfigured } from "@/lib/ai/client";
import { UNTRUSTED_DATA_RULE } from "@/lib/ai/prompt";
import { requireUser } from "@/lib/auth/dal";
import { logSecurityEvent } from "@/lib/auth/security-log";
import { claimEmail } from "@/lib/auth/service";
import { inspectDocx } from "@/lib/import/docx-check";
import {
  consumeEmailRateLimit,
  consumeRateLimitForCaller,
  consumeRateLimitForIp,
  refundEmailRateLimit,
} from "@/lib/rate-limit";
import { createResumeFromImport } from "@/lib/resume/service";
import { UPLOAD_MAX_BYTES } from "@/lib/validations/upload";

const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// `size` bytes that start with `head` (zero padded).
function bytesStartingWith(head: string, size: number) {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode(head).subarray(0, size));
  return bytes;
}

function fakePdf({
  size = 1000,
  type = "application/pdf",
  head = "%PDF-1.7",
}: { size?: number; type?: string; head?: string } = {}) {
  return new File([bytesStartingWith(head, size)], "resume.pdf", { type });
}

function fakeDocx({ size = 1000, head = "PK\x03\x04" }: { size?: number; head?: string } = {}) {
  return new File([bytesStartingWith(head, size)], "resume.docx", { type: DOCX_TYPE });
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
  // The import budget (spec 0007, AC-16) allows by default.
  vi.mocked(chargeAi).mockResolvedValue({ ok: true });
  // The limiter defaults to "allowed" for every spec that isn't about
  // rate limiting.
  const allowed = { allowed: true, limit: 20, remaining: 19, retryAfterSeconds: 0 };
  vi.mocked(consumeRateLimitForCaller).mockResolvedValue(allowed);
  vi.mocked(consumeRateLimitForIp).mockResolvedValue(allowed);
  vi.mocked(consumeEmailRateLimit).mockResolvedValue(allowed);
  vi.mocked(inspectDocx).mockReturnValue({ ok: true });
  vi.mocked(mammoth.extractRawText).mockResolvedValue({ value: "Ada Lovelace" } as never);
});

describe("importResumeAction", () => {
  // Authorization used to happen inside createResumeFromImport, which runs
  // after extraction — so an unauthenticated caller got the model run (and
  // the bill) before the sign-in error came back.
  it("rejects a signed-out caller before reading the file or calling the model", async () => {
    vi.mocked(requireUser).mockResolvedValue(null);

    const result = await importResumeAction(formDataWith("resume", fakePdf()));

    expect(result).toEqual({ error: "signInToImport" });
    expect(isAiConfigured).not.toHaveBeenCalled();
    expect(generateObject).not.toHaveBeenCalled();
    expect(createResumeFromImport).not.toHaveBeenCalled();
  });

  it("rejects when no file is provided", async () => {
    const result = await importResumeAction(formDataWith("resume", undefined));
    expect(result).toEqual({ error: "noFile" });
    expect(isAiConfigured).not.toHaveBeenCalled();
  });

  it("rejects a legacy .doc file with a specific message", async () => {
    const docFile = new File([new Uint8Array(10)], "resume.doc", { type: "application/msword" });
    const result = await importResumeAction(formDataWith("resume", docFile));
    expect(result).toEqual({ error: "legacyDoc" });
    expect(isAiConfigured).not.toHaveBeenCalled();
  });

  it("rejects a file that's neither PDF nor DOCX", async () => {
    const result = await importResumeAction(formDataWith("resume", fakePdf({ type: "image/png" })));
    expect(result).toEqual({ error: "wrongFileType" });
    expect(isAiConfigured).not.toHaveBeenCalled();
  });

  it("rejects a file over the 4,000,000 byte cap", async () => {
    const result = await importResumeAction(
      formDataWith("resume", fakePdf({ size: UPLOAD_MAX_BYTES + 1 })),
    );
    expect(result).toEqual({ error: "fileTooLarge" });
  });

  it("reports when AI features aren't configured", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(false);
    const result = await importResumeAction(formDataWith("resume", fakePdf()));
    expect(result).toEqual({ error: "aiNotConfigured" });
    expect(chargeAi).not.toHaveBeenCalled();
  });

  // Spec 0007, AC-16: the signed in import is charged on the `upload`
  // budget, after every free check and before the model call.
  describe("import budget", () => {
    beforeEach(() => {
      vi.mocked(isAiConfigured).mockResolvedValue(true);
      vi.mocked(generateObject).mockResolvedValue({ object: { personalDetails: {} } } as never);
      vi.mocked(createResumeFromImport).mockResolvedValue("new-id");
    });

    it("charges the user's `upload` budget once, before the model call", async () => {
      await importResumeAction(formDataWith("resume", fakePdf()));

      expect(chargeAi).toHaveBeenCalledTimes(1);
      expect(chargeAi).toHaveBeenCalledWith("import", "u1", {
        account: "upload",
        address: "upload",
      });
      expect(vi.mocked(chargeAi).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(generateObject).mock.invocationCallOrder[0],
      );
    });

    it("a refused charge returns tooManyUploads and calls no model", async () => {
      vi.mocked(chargeAi).mockResolvedValue({ ok: false });

      const result = await importResumeAction(formDataWith("resume", fakePdf()));

      expect(result).toEqual({ error: "tooManyUploads" });
      expect(generateObject).not.toHaveBeenCalled();
      expect(createResumeFromImport).not.toHaveBeenCalled();
    });

    it("a bad file, a signed out caller and a missing config are never charged", async () => {
      await importResumeAction(formDataWith("resume", fakePdf({ type: "image/png" })));
      await importResumeAction(formDataWith("resume", fakePdf({ size: UPLOAD_MAX_BYTES + 1 })));
      vi.mocked(requireUser).mockResolvedValueOnce(null);
      await importResumeAction(formDataWith("resume", fakePdf()));
      vi.mocked(isAiConfigured).mockResolvedValueOnce(false);
      await importResumeAction(formDataWith("resume", fakePdf()));

      expect(chargeAi).not.toHaveBeenCalled();
    });

    it("a failed model call keeps the charge and returns importFailed", async () => {
      vi.mocked(generateObject).mockRejectedValue(new Error("model unavailable"));

      const result = await importResumeAction(formDataWith("resume", fakePdf()));

      expect(result).toEqual({ error: "importFailed" });
      expect(chargeAi).toHaveBeenCalledTimes(1);
    });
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

    expect(result).toEqual({ error: "importFailed" });
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "ai_failed",
      reason: "error",
      feature: "import",
      error: "Error",
    });
  });

  // covers: spec 0007 AC-11, AC-13 (a provider error carries the request
  // body, which holds the document: only its name and status are logged)
  it("logs a provider failure without the document, and a timeout as a timeout", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(generateObject).mockRejectedValue(
      new APICallError({
        message: "bad",
        url: "https://gateway.example",
        requestBodyValues: { pdf: "JVBERi0xLjcgYWRhQGV4YW1wbGUuY29t" },
        statusCode: 402,
      }),
    );

    expect(await importResumeAction(formDataWith("resume", fakePdf()))).toEqual({
      error: "importFailed",
    });
    expect(logSecurityEvent).toHaveBeenLastCalledWith({
      event: "ai_failed",
      reason: "error",
      feature: "import",
      error: "AI_APICallError",
      status: 402,
    });
    expect(JSON.stringify(vi.mocked(logSecurityEvent).mock.calls)).not.toContain("JVBERi0");

    vi.mocked(generateObject).mockRejectedValue(new DOMException("t", "TimeoutError"));
    expect(await importResumeAction(formDataWith("resume", fakePdf()))).toEqual({
      error: "importFailed",
    });
    expect(logSecurityEvent).toHaveBeenLastCalledWith({
      event: "ai_failed",
      reason: "timeout",
      feature: "import",
      error: "TimeoutError",
    });
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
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
      error: "tooManyUploads",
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
      error: "tooManyUploads",
    });
    expect(claimEmail).not.toHaveBeenCalled();
    expect(generateObject).not.toHaveBeenCalled();
  });
});

describe("uploadCvAction", () => {
  // Spec 0007, AC-16: the homepage upload keeps its own `upload` charges
  // (before its file checks, spec 0005) and never goes through chargeAi.
  it("never charges through chargeAi, even on a full successful upload (AC-16)", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockResolvedValue({
      claimed: true,
      user: { _id: "u1" },
      claimToken: "claim-token",
    } as never);
    vi.mocked(signIn).mockResolvedValue(undefined as never);
    vi.mocked(generateObject).mockResolvedValue({ object: { personalDetails: {} } } as never);
    vi.mocked(createResumeFromImport).mockResolvedValue("new-id");

    await uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"));

    expect(generateObject).toHaveBeenCalledTimes(1);
    expect(chargeAi).not.toHaveBeenCalled();
    expect(consumeRateLimitForCaller).toHaveBeenCalledWith("upload");
  });

  it("rejects when no file is provided", async () => {
    const result = await uploadCvAction(formDataWithEmail(undefined, "a@b.com"));
    expect(result).toEqual({ error: "noFile" });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("rejects an invalid email before touching the file", async () => {
    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "not-an-email"));
    expect(result).toEqual({ error: "invalidEmail" });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("rejects a legacy .doc file with a specific message", async () => {
    const docFile = new File([new Uint8Array(10)], "resume.doc", { type: "application/msword" });
    const result = await uploadCvAction(formDataWithEmail(docFile, "a@b.com"));
    expect(result).toEqual({ error: "legacyDoc" });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("rejects a file that's neither PDF nor DOCX", async () => {
    const result = await uploadCvAction(
      formDataWithEmail(new File([new Uint8Array(10)], "x.png", { type: "image/png" }), "a@b.com"),
    );
    expect(result).toEqual({ error: "wrongFileType" });
  });

  it("rejects a file over the 4,000,000 byte cap", async () => {
    const result = await uploadCvAction(
      formDataWithEmail(fakePdf({ size: UPLOAD_MAX_BYTES + 1 }), "a@b.com"),
    );
    expect(result).toEqual({ error: "fileTooLarge" });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("reports when AI features aren't configured", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(false);
    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "a@b.com"));
    expect(result).toEqual({ error: "aiNotConfigured" });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("returns the collision message and never signs in when the email is already claimed", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockResolvedValue({ claimed: false, sent: true });

    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "taken@b.com"));

    expect(result).toEqual({ error: "emailExists" });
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

    expect(claimEmail).toHaveBeenCalledWith("new@b.com", "new", "en");
    expect(signIn).toHaveBeenCalledWith("onboarding-claim", {
      token: "claim-token",
      redirect: false,
    });
    // The new session isn't readable until the next request, so the owner
    // has to be handed over rather than looked up.
    expect(createResumeFromImport).toHaveBeenCalledWith(expect.anything(), "en", "u1");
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
    expect(call.messages[0].content).toContain("<document>\nAda Lovelace\nEngineer\n</document>");
    expect(result).toEqual({ id: "new-id" });
  });

  it("returns a friendly error when signIn fails after a successful claim", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockResolvedValue({ claimed: true, user: { _id: "u1" } } as never);
    vi.mocked(signIn).mockRejectedValue(new AuthError("CredentialsSignin"));

    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"));

    expect(result).toEqual({ error: "signInFailed" });
  });

  it("says the account is ready when the model fails after signing in", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockResolvedValue({ claimed: true, user: { _id: "u1" } } as never);
    vi.mocked(signIn).mockResolvedValue(undefined as never);
    vi.mocked(generateObject).mockRejectedValue(new Error("model unavailable"));

    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"));

    expect(result).toEqual({ error: "importFailedSignedIn" });
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "ai_failed",
      reason: "error",
      feature: "upload_cv",
      error: "Error",
    });
  });

  // covers: AC-5, AC-13 (a good file still meets the email budget before any claim)
  it("refuses with the translated message when the email budget is used up, before the claim", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(consumeEmailRateLimit).mockResolvedValue({
      allowed: false,
      limit: 5,
      remaining: 0,
      retryAfterSeconds: 60,
    });

    const result = await uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"));

    expect(result).toEqual({ error: "tooManyRequests" });
    expect(claimEmail).not.toHaveBeenCalled();
    expect(generateObject).not.toHaveBeenCalled();
  });

  it("gives the email budget back and rethrows when the claim itself throws", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockRejectedValue(new Error("database down"));

    await expect(uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"))).rejects.toThrow(
      "database down",
    );

    expect(refundEmailRateLimit).toHaveBeenCalledWith("new@b.com");
    expect(generateObject).not.toHaveBeenCalled();
  });

  it("rethrows a sign in error that is not an AuthError", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(claimEmail).mockResolvedValue({ claimed: true, user: { _id: "u1" } } as never);
    vi.mocked(signIn).mockRejectedValue(new Error("redirect"));

    await expect(uploadCvAction(formDataWithEmail(fakePdf(), "new@b.com"))).rejects.toThrow(
      "redirect",
    );
    expect(generateObject).not.toHaveBeenCalled();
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
      expect(result).toEqual({ error: "noFile" });
      expect(requireUser).not.toHaveBeenCalled();
    },
  );

  it.each([null, { resume: "x" }, "form", 42])(
    "uploadCvAction refuses %j without spending an upload",
    async (formData) => {
      const result = await uploadCvAction(formData as never);
      expect(result).toEqual({ error: "noFile" });
      expect(consumeRateLimitForCaller).not.toHaveBeenCalled();
      expect(consumeRateLimitForIp).not.toHaveBeenCalled();
    },
  );
});

// Spec 0005, AC-2 to AC-5: the real bytes are checked, and every check runs
// before the model call and, on the homepage, before the account claim.
describe("import file checks", () => {
  beforeEach(() => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(generateObject).mockResolvedValue({ object: { personalDetails: {} } } as never);
    vi.mocked(createResumeFromImport).mockResolvedValue("new-id");
  });

  it("accepts a PDF of exactly the cap", async () => {
    const result = await importResumeAction(
      formDataWith("resume", fakePdf({ size: UPLOAD_MAX_BYTES })),
    );
    expect(result).toEqual({ id: "new-id" });
  });

  it("refuses a PDF whose bytes are not a PDF, before any model call", async () => {
    const result = await importResumeAction(
      formDataWith("resume", fakePdf({ head: "just some text" })),
    );

    expect(result).toEqual({ error: "wrongFileType" });
    expect(generateObject).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "upload_rejected",
      kind: "pdf",
      reason: "signature",
      action: "importResumeAction",
    });
  });

  it("accepts a PDF signature inside the first kilobyte", async () => {
    const bytes = new Uint8Array(2_000);
    bytes.set(new TextEncoder().encode("%PDF-1.4"), 1_000);
    const file = new File([bytes], "resume.pdf", { type: "application/pdf" });

    expect(await importResumeAction(formDataWith("resume", file))).toEqual({ id: "new-id" });
  });

  it("refuses a PDF signature past the first kilobyte", async () => {
    const bytes = new Uint8Array(2_000);
    bytes.set(new TextEncoder().encode("%PDF-1.4"), 1_020);
    const file = new File([bytes], "resume.pdf", { type: "application/pdf" });

    expect(await importResumeAction(formDataWith("resume", file))).toEqual({
      error: "wrongFileType",
    });
  });

  it("refuses a DOCX that is not a zip at all, logged as a signature mismatch", async () => {
    vi.mocked(inspectDocx).mockReturnValue({ ok: false, reason: "zip_structure" });

    const result = await importResumeAction(formDataWith("resume", fakeDocx({ head: "%PDF-" })));

    expect(result).toEqual({ error: "wrongFileType" });
    expect(mammoth.extractRawText).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "upload_rejected",
      kind: "docx",
      reason: "signature",
      action: "importResumeAction",
    });
  });

  it.each([
    ["zip_size", "fileTooComplex"],
    ["zip_entries", "fileTooComplex"],
    ["zip_structure", "wrongFileType"],
    ["zip_method", "wrongFileType"],
    ["zip_encrypted", "wrongFileType"],
    ["zip_missing_document", "wrongFileType"],
  ] as const)("maps the zip refusal %s to %s, before mammoth", async (reason, error) => {
    vi.mocked(inspectDocx).mockReturnValue({ ok: false, reason });

    const result = await importResumeAction(formDataWith("resume", fakeDocx()));

    expect(result).toEqual({ error });
    expect(mammoth.extractRawText).not.toHaveBeenCalled();
    expect(generateObject).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "upload_rejected",
      kind: "docx",
      reason,
      action: "importResumeAction",
    });
  });

  it("refuses a DOCX with no text, without a model call", async () => {
    vi.mocked(mammoth.extractRawText).mockResolvedValue({ value: "  \n\t " } as never);

    const result = await importResumeAction(formDataWith("resume", fakeDocx()));

    expect(result).toEqual({ error: "emptyDocument" });
    expect(generateObject).not.toHaveBeenCalled();
  });

  it("refuses DOCX text over 50,000 characters and never sends it to the model", async () => {
    vi.mocked(mammoth.extractRawText).mockResolvedValue({ value: "a".repeat(50_001) } as never);

    const result = await importResumeAction(formDataWith("resume", fakeDocx()));

    expect(result).toEqual({ error: "textTooLong" });
    expect(generateObject).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "upload_rejected",
      kind: "docx",
      reason: "text_length",
      action: "importResumeAction",
    });
  });

  it("accepts DOCX text of exactly 50,000 characters", async () => {
    vi.mocked(mammoth.extractRawText).mockResolvedValue({ value: "a".repeat(50_000) } as never);

    expect(await importResumeAction(formDataWith("resume", fakeDocx()))).toEqual({ id: "new-id" });
  });

  it("caps the model's output on both file kinds", async () => {
    await importResumeAction(formDataWith("resume", fakePdf()));
    await importResumeAction(formDataWith("resume", fakeDocx()));

    // Spec 0007, AC-13: one paid call, bounded in time, data rule in place.
    for (const [options] of vi.mocked(generateObject).mock.calls) {
      expect(options).toMatchObject({ maxOutputTokens: 16_000, maxRetries: 0 });
      expect(options.abortSignal).toBeInstanceOf(AbortSignal);
      expect(options.system).toContain(UNTRUSTED_DATA_RULE);
    }
    expect(generateObject).toHaveBeenCalledTimes(2);
  });

  // covers: AC-1 (the bytes actually read count, not the size the caller claims)
  it("refuses a file whose real bytes are over the cap even when it claims to be small", async () => {
    class LyingFile extends File {
      override get size() {
        return 1_000;
      }
    }
    const file = new LyingFile([bytesStartingWith("%PDF-1.7", UPLOAD_MAX_BYTES + 1)], "r.pdf", {
      type: "application/pdf",
    });

    const result = await importResumeAction(formDataWith("resume", file));

    expect(result).toEqual({ error: "fileTooLarge" });
    expect(generateObject).not.toHaveBeenCalled();
  });

  // covers: AC-2, AC-3, AC-14 (a DOCX whose zip is sound but whose content
  // mammoth cannot read is a wrong file, not a crash)
  it("refuses a DOCX that mammoth cannot read, logged as a zip structure refusal", async () => {
    vi.mocked(mammoth.extractRawText).mockRejectedValue(new Error("Could not find body"));

    const result = await importResumeAction(formDataWith("resume", fakeDocx()));

    expect(result).toEqual({ error: "wrongFileType" });
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "upload_rejected",
      kind: "docx",
      reason: "zip_structure",
      action: "importResumeAction",
    });
    expect(generateObject).not.toHaveBeenCalled();
  });

  it("on the homepage, a DOCX mammoth cannot read creates no account", async () => {
    vi.mocked(mammoth.extractRawText).mockRejectedValue(new Error("Could not find body"));

    const result = await uploadCvAction(formDataWithEmail(fakeDocx(), "new@b.com"));

    expect(result).toEqual({ error: "wrongFileType" });
    expect(consumeEmailRateLimit).not.toHaveBeenCalled();
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("checks the file before the AI configuration", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(false);

    const result = await importResumeAction(formDataWith("resume", fakePdf({ head: "nope" })));

    expect(result).toEqual({ error: "wrongFileType" });
  });

  it.each([
    ["a non PDF", () => fakePdf({ head: "plain text" })],
    ["a refused zip", () => fakeDocx()],
    ["an empty DOCX", () => fakeDocx()],
  ])("on the homepage, %s creates no account and uses no email budget", async (label, make) => {
    if (label === "a refused zip") {
      vi.mocked(inspectDocx).mockReturnValue({ ok: false, reason: "zip_size" });
    }
    if (label === "an empty DOCX") {
      vi.mocked(mammoth.extractRawText).mockResolvedValue({ value: "" } as never);
    }

    const result = await uploadCvAction(formDataWithEmail(make(), "new@b.com"));

    expect(result).toHaveProperty("error");
    expect(consumeEmailRateLimit).not.toHaveBeenCalled();
    expect(claimEmail).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
    expect(generateObject).not.toHaveBeenCalled();
  });

  it("on the homepage, shows the file error rather than the collision for a taken email", async () => {
    vi.mocked(claimEmail).mockResolvedValue({ claimed: false, sent: true });

    const result = await uploadCvAction(formDataWithEmail(fakePdf({ head: "no" }), "taken@b.com"));

    expect(result).toEqual({ error: "wrongFileType" });
    expect(claimEmail).not.toHaveBeenCalled();
  });

  it("on the homepage, runs mammoth before the claim", async () => {
    vi.mocked(claimEmail).mockResolvedValue({ claimed: true, user: { _id: "u1" } } as never);
    vi.mocked(signIn).mockResolvedValue(undefined as never);

    await uploadCvAction(formDataWithEmail(fakeDocx(), "new@b.com"));

    const mammothOrder = vi.mocked(mammoth.extractRawText).mock.invocationCallOrder[0];
    const claimOrder = vi.mocked(claimEmail).mock.invocationCallOrder[0];
    expect(mammothOrder).toBeLessThan(claimOrder);
  });
});
