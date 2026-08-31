import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/env", () => ({
  env: { APP_URL: "https://jovra.test", EMAIL_FROM: "x@jovra.test" },
}));
vi.mock("@/lib/email", () => ({
  sendVerificationEmail: vi.fn().mockResolvedValue(undefined),
  sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
  sendLoginCodeEmail: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/models/User", () => ({
  UserModel: {
    findOne: vi.fn(),
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    create: vi.fn(),
    deleteOne: vi.fn(),
  },
}));

import {
  linkGithubAccount,
  registerUser,
  requestLoginCode,
  requestPasswordReset,
  resetPassword,
  verifyEmailToken,
  verifyLoginCode,
} from "@/lib/auth/service";
import { sendLoginCodeEmail, sendPasswordResetEmail, sendVerificationEmail } from "@/lib/email";
import { UserModel } from "@/models/User";

function queryMock(resolvedValue: unknown) {
  const q = {
    select: vi.fn(() => q),
    lean: vi.fn(() => Promise.resolve(resolvedValue)),
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve(resolvedValue).then(resolve, reject),
  };
  return q;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("registerUser", () => {
  it("rejects a duplicate email without creating a user", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock({ _id: "existing" }) as never);

    const result = await registerUser({ email: "a@b.com", name: "Ada", password: "long-enough" });

    expect(result).toEqual({
      error: "An account with this email already exists.",
      code: "email_taken",
    });
    expect(UserModel.create).not.toHaveBeenCalled();
  });

  it("creates a user with a hashed password and sends a verification email", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(UserModel.create).mockResolvedValue({ _id: "new-id" } as never);

    const result = await registerUser({ email: "a@b.com", name: "Ada", password: "long-enough" });

    expect(result).toEqual({ success: true });
    const createArg = vi.mocked(UserModel.create).mock.calls[0][0] as {
      passwordHash: string;
      emailVerificationTokenHash: string;
    };
    expect(createArg.passwordHash).not.toBe("long-enough");
    expect(createArg.passwordHash.length).toBeGreaterThan(20);
    expect(sendVerificationEmail).toHaveBeenCalledWith(
      "a@b.com",
      expect.stringContaining("https://jovra.test/api/auth/verify-email?token="),
    );
  });

  it("rolls back the created account when the verification email fails to send", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(UserModel.create).mockResolvedValue({ _id: "new-id" } as never);
    vi.mocked(sendVerificationEmail).mockRejectedValueOnce(new Error("delivery failed"));

    const result = await registerUser({ email: "a@b.com", name: "Ada", password: "long-enough" });

    expect(result.error).toBe(
      "We couldn't send the verification email. Please try again in a moment.",
    );
    expect(UserModel.deleteOne).toHaveBeenCalledWith({ _id: "new-id" });
  });
});

describe("verifyEmailToken", () => {
  it("fails for an unknown or expired token", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    expect(await verifyEmailToken("bad-token")).toEqual({ success: false });
  });

  it("marks the user verified and clears the token on success", async () => {
    const user = {
      emailVerifiedAt: null,
      emailVerificationTokenHash: "hash",
      emailVerificationTokenExpiresAt: new Date(),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    const result = await verifyEmailToken("good-token");

    expect(result).toEqual({ success: true });
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
    expect(user.emailVerificationTokenHash).toBeNull();
    expect(user.save).toHaveBeenCalled();
  });
});

describe("requestPasswordReset", () => {
  it("resolves silently (no error, no email) when the account doesn't exist", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    await expect(requestPasswordReset("nobody@x.com")).resolves.toBeUndefined();
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("sets a reset token and sends the email for a real account", async () => {
    const user = { save: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await requestPasswordReset("a@b.com");

    expect(user.save).toHaveBeenCalled();
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(
      "a@b.com",
      expect.stringContaining("https://jovra.test/reset-password?token="),
    );
  });

  it("never throws even if email delivery fails (would leak account existence)", async () => {
    const user = { save: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);
    vi.mocked(sendPasswordResetEmail).mockRejectedValueOnce(new Error("delivery failed"));

    await expect(requestPasswordReset("a@b.com")).resolves.toBeUndefined();
  });
});

describe("resetPassword", () => {
  it("rejects an invalid or expired token", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    expect(await resetPassword({ token: "bad", password: "long-enough" })).toEqual({
      error: "Invalid or expired reset link.",
    });
  });

  it("hashes the new password and clears the reset token", async () => {
    const user = {
      passwordHash: "old-hash",
      passwordResetTokenHash: "hash",
      passwordResetTokenExpiresAt: new Date(),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    const result = await resetPassword({ token: "good", password: "new-long-enough" });

    expect(result).toEqual({ success: true });
    expect(user.passwordHash).not.toBe("old-hash");
    expect(user.passwordResetTokenHash).toBeNull();
  });
});

describe("requestLoginCode", () => {
  it("creates a new user (passwordless signup) when the email has no account", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    const created = { loginCodeLastSentAt: null, save: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(UserModel.create).mockResolvedValue(created as never);

    await requestLoginCode("new@x.com");

    expect(UserModel.create).toHaveBeenCalledWith({ email: "new@x.com", name: "new" });
    expect(sendLoginCodeEmail).toHaveBeenCalledWith("new@x.com", expect.stringMatching(/^\d{6}$/));
  });

  it("no-ops (doesn't resend) within the cooldown window", async () => {
    const user = {
      loginCodeLastSentAt: new Date(),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await requestLoginCode("a@b.com");

    expect(user.save).not.toHaveBeenCalled();
    expect(sendLoginCodeEmail).not.toHaveBeenCalled();
  });

  it("sends a fresh code once the cooldown has elapsed", async () => {
    const user: {
      loginCodeLastSentAt: Date;
      loginCodeAttempts?: number;
      save: () => Promise<void>;
    } = {
      loginCodeLastSentAt: new Date(Date.now() - 61_000),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await requestLoginCode("a@b.com");

    expect(user.save).toHaveBeenCalled();
    expect(user.loginCodeAttempts).toBe(0);
    expect(sendLoginCodeEmail).toHaveBeenCalled();
  });
});

describe("verifyLoginCode", () => {
  it("rejects when there's no pending code at all", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({ loginCodeHash: null } as never);
    expect(await verifyLoginCode({ email: "a@b.com", code: "123456" })).toEqual({
      error: "Invalid or expired code.",
    });
  });

  it("rejects an expired code", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({
      loginCodeHash: "hash",
      loginCodeExpiresAt: new Date(Date.now() - 1000),
      loginCodeAttempts: 0,
    } as never);
    expect(await verifyLoginCode({ email: "a@b.com", code: "123456" })).toEqual({
      error: "Invalid or expired code.",
    });
  });

  it("rejects once max attempts is reached, even with time left on the clock", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({
      loginCodeHash: "hash",
      loginCodeExpiresAt: new Date(Date.now() + 60_000),
      loginCodeAttempts: 5,
    } as never);
    expect(await verifyLoginCode({ email: "a@b.com", code: "123456" })).toEqual({
      error: "Invalid or expired code.",
    });
  });

  it("increments attempts and rejects on a wrong code", async () => {
    const user = {
      loginCodeHash: "correct-hash",
      loginCodeExpiresAt: new Date(Date.now() + 60_000),
      loginCodeAttempts: 1,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    const result = await verifyLoginCode({ email: "a@b.com", code: "000000" });

    expect(result).toEqual({ error: "Invalid or expired code." });
    expect(user.loginCodeAttempts).toBe(2);
    expect(user.save).toHaveBeenCalled();
  });

  it("succeeds, clears the code, and marks the email verified on first success", async () => {
    const { hashToken } = await import("@/lib/auth/tokens");
    const user = {
      loginCodeHash: hashToken("123456"),
      loginCodeExpiresAt: new Date(Date.now() + 60_000),
      loginCodeAttempts: 0,
      emailVerifiedAt: null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    const result = await verifyLoginCode({ email: "a@b.com", code: "123456" });

    expect(result.success).toBe(true);
    expect(user.loginCodeHash).toBeNull();
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
  });

  it("doesn't overwrite an already-set emailVerifiedAt", async () => {
    const { hashToken } = await import("@/lib/auth/tokens");
    const originalDate = new Date("2020-01-01T00:00:00.000Z");
    const user = {
      loginCodeHash: hashToken("123456"),
      loginCodeExpiresAt: new Date(Date.now() + 60_000),
      loginCodeAttempts: 0,
      emailVerifiedAt: originalDate,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await verifyLoginCode({ email: "a@b.com", code: "123456" });

    expect(user.emailVerifiedAt).toBe(originalDate);
  });
});

describe("linkGithubAccount", () => {
  it("rejects when the account has no password (GitHub-only account)", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({ passwordHash: null } as never);
    expect(await linkGithubAccount({ email: "a@b.com", password: "x" })).toEqual({
      error: "Incorrect password.",
    });
  });

  it("rejects an incorrect password", async () => {
    const { hashPassword } = await import("@/lib/auth/password");
    const user = { passwordHash: await hashPassword("correct-password") };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    expect(await linkGithubAccount({ email: "a@b.com", password: "wrong" })).toEqual({
      error: "Incorrect password.",
    });
  });

  it("rejects when there's no pending GitHub link to complete", async () => {
    const { hashPassword } = await import("@/lib/auth/password");
    const user = {
      passwordHash: await hashPassword("correct-password"),
      pendingGithubId: null,
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    const result = await linkGithubAccount({ email: "a@b.com", password: "correct-password" });
    expect(result.error).toContain("expired");
  });

  it("rejects an expired pending link", async () => {
    const { hashPassword } = await import("@/lib/auth/password");
    const user = {
      passwordHash: await hashPassword("correct-password"),
      pendingGithubId: "gh-1",
      pendingGithubLinkExpiresAt: new Date(Date.now() - 1000),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    const result = await linkGithubAccount({ email: "a@b.com", password: "correct-password" });
    expect(result.error).toContain("expired");
  });

  it("links the account and clears pending fields on success", async () => {
    const { hashPassword } = await import("@/lib/auth/password");
    const user = {
      passwordHash: await hashPassword("correct-password"),
      pendingGithubId: "gh-1",
      pendingGithubImage: "https://gh.com/avatar.png",
      pendingGithubLinkExpiresAt: new Date(Date.now() + 60_000),
      githubId: null,
      image: null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    const result = await linkGithubAccount({ email: "a@b.com", password: "correct-password" });

    expect(result).toEqual({ success: true });
    expect(user.githubId).toBe("gh-1");
    expect(user.image).toBe("https://gh.com/avatar.png");
    expect(user.pendingGithubId).toBeNull();
  });
});
