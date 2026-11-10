import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/env", () => ({
  env: { APP_URL: "https://jovra.test", EMAIL_FROM: "x@jovra.test" },
}));
vi.mock("@/lib/email", () => ({
  sendVerificationEmail: vi.fn().mockResolvedValue(undefined),
  sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
  sendLoginLinkEmail: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/models/User", () => ({
  UserModel: {
    findOne: vi.fn(),
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    findOneAndUpdate: vi.fn(),
    create: vi.fn(),
    deleteOne: vi.fn(),
  },
}));

import {
  claimEmail,
  consumeOnboardingClaimToken,
  getPendingGithubLink,
  linkGithubAccount,
  registerUser,
  requestLoginLink,
  requestPasswordReset,
  resetPassword,
  verifyEmailToken,
  verifyLoginLinkToken,
} from "@/lib/auth/service";
import { hashToken } from "@/lib/auth/tokens";
import { sendLoginLinkEmail, sendPasswordResetEmail, sendVerificationEmail } from "@/lib/email";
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

  // The reset link reached this inbox, which is the same proof the
  // verification token carries. Without stamping it, an account someone
  // else registered under this address stays unusable for its real owner:
  // they set a password here and are still refused at sign-in.
  it("marks an unverified account verified, since the reset link proves the inbox", async () => {
    const user = {
      passwordHash: null,
      emailVerifiedAt: null,
      emailVerificationTokenHash: "pending",
      emailVerificationTokenExpiresAt: new Date(Date.now() + 60_000),
      passwordResetTokenHash: "hash",
      passwordResetTokenExpiresAt: new Date(Date.now() + 60_000),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await resetPassword({ token: "good", password: "new-long-enough" });

    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
    expect(user.emailVerificationTokenHash).toBeNull();
    expect(user.emailVerificationTokenExpiresAt).toBeNull();
  });

  // Sessions are stateless JWTs, so this stamp is the whole revocation
  // mechanism (auth.ts's jwt callback enforces it). A reset is what someone
  // does after noticing their account is compromised; without this the
  // intruder's token kept working for the rest of its 30-day life.
  it("stamps sessionsValidFrom so sessions older than the reset are evicted", async () => {
    const before = Date.now();
    const user = {
      passwordHash: "old-hash",
      emailVerifiedAt: new Date("2020-01-01T00:00:00.000Z"),
      passwordResetTokenHash: "hash",
      passwordResetTokenExpiresAt: new Date(Date.now() + 60_000),
      sessionsValidFrom: null as Date | null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await resetPassword({ token: "good", password: "new-long-enough" });

    expect(user.sessionsValidFrom).toBeInstanceOf(Date);
    expect(user.sessionsValidFrom!.getTime()).toBeGreaterThanOrEqual(before);
    expect(user.save).toHaveBeenCalled();
  });

  it("leaves an already-set emailVerifiedAt where it is", async () => {
    const originalDate = new Date("2020-01-01T00:00:00.000Z");
    const user = {
      passwordHash: "old-hash",
      emailVerifiedAt: originalDate,
      passwordResetTokenHash: "hash",
      passwordResetTokenExpiresAt: new Date(Date.now() + 60_000),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await resetPassword({ token: "good", password: "new-long-enough" });

    expect(user.emailVerifiedAt).toBe(originalDate);
  });
});

describe("requestLoginLink", () => {
  it("creates a new user (passwordless signup) when the email has no account", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    const created = { loginLinkLastSentAt: null, save: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(UserModel.create).mockResolvedValue(created as never);

    await requestLoginLink("new@x.com");

    expect(UserModel.create).toHaveBeenCalledWith({ email: "new@x.com", name: "new" });
    expect(sendLoginLinkEmail).toHaveBeenCalledWith(
      "new@x.com",
      expect.stringContaining("https://jovra.test/login-link?token="),
    );
  });

  it("no-ops (doesn't resend) within the cooldown window", async () => {
    const user = {
      loginLinkLastSentAt: new Date(),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await requestLoginLink("a@b.com");

    expect(user.save).not.toHaveBeenCalled();
    expect(sendLoginLinkEmail).not.toHaveBeenCalled();
  });

  it("sends a fresh link once the cooldown has elapsed", async () => {
    const user = {
      loginLinkLastSentAt: new Date(Date.now() - 61_000),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await requestLoginLink("a@b.com");

    expect(user.save).toHaveBeenCalled();
    expect(sendLoginLinkEmail).toHaveBeenCalled();
  });
});

describe("verifyLoginLinkToken", () => {
  it("rejects when the token doesn't match any pending link (unknown or expired)", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    expect(await verifyLoginLinkToken("bad-token")).toEqual({
      error: "Invalid or expired link.",
    });
  });

  it("succeeds, clears the token, and marks the email verified on first success", async () => {
    const user = {
      loginLinkTokenHash: "hash",
      loginLinkTokenExpiresAt: new Date(Date.now() + 60_000),
      emailVerifiedAt: null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    const result = await verifyLoginLinkToken("good-token");

    expect(result.success).toBe(true);
    expect(user.loginLinkTokenHash).toBeNull();
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
  });

  it("doesn't overwrite an already-set emailVerifiedAt", async () => {
    const originalDate = new Date("2020-01-01T00:00:00.000Z");
    const user = {
      loginLinkTokenHash: "hash",
      loginLinkTokenExpiresAt: new Date(Date.now() + 60_000),
      emailVerifiedAt: originalDate,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await verifyLoginLinkToken("good-token");

    expect(user.emailVerifiedAt).toBe(originalDate);
  });

  // Account pre-hijacking: anyone can register an address they don't own,
  // which stores their password on an unverified account and occupies the
  // address. The real owner later signs in the way the UI steers them —
  // a magic link — and that used to verify the account while leaving the
  // stranger's password live, giving them credentials access to everything
  // the owner built afterwards.
  it("drops a password set while the account was still unverified", async () => {
    const user = {
      loginLinkTokenHash: "hash",
      loginLinkTokenExpiresAt: new Date(Date.now() + 60_000),
      emailVerifiedAt: null,
      passwordHash: "hash-of-a-password-the-owner-never-chose",
      emailVerificationTokenHash: "pending",
      emailVerificationTokenExpiresAt: new Date(Date.now() + 60_000),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    const result = await verifyLoginLinkToken("good-token");

    expect(result.success).toBe(true);
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
    expect(user.passwordHash).toBeNull();
    expect(user.emailVerificationTokenHash).toBeNull();
    expect(user.emailVerificationTokenExpiresAt).toBeNull();
  });

  // claimEmail signs its visitor straight in to a brand-new unverified
  // account under whatever address they typed, so a session on an
  // unverified account is not evidence of ownership either.
  it("revokes sessions established while the account was unverified", async () => {
    const before = Date.now();
    const user = {
      loginLinkTokenHash: "hash",
      loginLinkTokenExpiresAt: new Date(Date.now() + 60_000),
      emailVerifiedAt: null,
      sessionsValidFrom: null as Date | null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await verifyLoginLinkToken("good-token");

    expect(user.sessionsValidFrom).toBeInstanceOf(Date);
    expect(user.sessionsValidFrom!.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("does not revoke sessions on a magic-link sign-in to an already-verified account", async () => {
    const user = {
      loginLinkTokenHash: "hash",
      loginLinkTokenExpiresAt: new Date(Date.now() + 60_000),
      emailVerifiedAt: new Date("2020-01-01T00:00:00.000Z"),
      sessionsValidFrom: null as Date | null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await verifyLoginLinkToken("good-token");

    expect(user.sessionsValidFrom).toBeNull();
  });

  // The mirror case: on a verified account the password was either chosen
  // after that verification or set through a reset link, so it is the
  // owner's and a magic-link sign-in must not disturb it.
  it("keeps the password of an account that was already verified", async () => {
    const user = {
      loginLinkTokenHash: "hash",
      loginLinkTokenExpiresAt: new Date(Date.now() + 60_000),
      emailVerifiedAt: new Date("2020-01-01T00:00:00.000Z"),
      passwordHash: "the-owner-s-own-hash",
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await verifyLoginLinkToken("good-token");

    expect(user.passwordHash).toBe("the-owner-s-own-hash");
  });

  // A passwordless account can never complete GitHub linking through
  // linkGithubAccount (no password to verify) — clicking this magic link
  // is its own proof of the same inbox ownership, so it completes any
  // still-pending link as a side effect instead of leaving it to expire.
  it("completes a pending GitHub link when one is still unexpired", async () => {
    const user = {
      loginLinkTokenHash: "hash",
      loginLinkTokenExpiresAt: new Date(Date.now() + 60_000),
      emailVerifiedAt: new Date(),
      pendingGithubId: "gh-123",
      pendingGithubImage: "https://example.com/avatar.png",
      pendingGithubLinkExpiresAt: new Date(Date.now() + 60_000),
      githubId: null,
      image: null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await verifyLoginLinkToken("good-token");

    expect(user.githubId).toBe("gh-123");
    expect(user.image).toBe("https://example.com/avatar.png");
    expect(user.pendingGithubId).toBeNull();
    expect(user.pendingGithubImage).toBeNull();
    expect(user.pendingGithubLinkExpiresAt).toBeNull();
  });

  it("leaves an expired pending GitHub link untouched", async () => {
    const user = {
      loginLinkTokenHash: "hash",
      loginLinkTokenExpiresAt: new Date(Date.now() + 60_000),
      emailVerifiedAt: new Date(),
      pendingGithubId: "gh-123",
      pendingGithubImage: null,
      pendingGithubLinkExpiresAt: new Date(Date.now() - 1_000),
      githubId: null,
      image: null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await verifyLoginLinkToken("good-token");

    expect(user.githubId).toBeNull();
    expect(user.pendingGithubId).toBe("gh-123");
  });

  it("is a no-op for an account with no pending GitHub link", async () => {
    const user = {
      loginLinkTokenHash: "hash",
      loginLinkTokenExpiresAt: new Date(Date.now() + 60_000),
      emailVerifiedAt: new Date(),
      pendingGithubId: null,
      pendingGithubImage: null,
      pendingGithubLinkExpiresAt: null,
      githubId: null,
      image: null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    const result = await verifyLoginLinkToken("good-token");

    expect(result.success).toBe(true);
    expect(user.githubId).toBeNull();
  });
});

describe("getPendingGithubLink", () => {
  // The query itself is the control: the page's email comes from an
  // unauthenticated query parameter, so only an account that auth.ts's
  // signIn callback just stamped mid-OAuth gets any answer at all.
  it("matches only an account with an unexpired pending link", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock({ passwordHash: "hashed" }) as never);

    await getPendingGithubLink("a@b.com");

    expect(UserModel.findOne).toHaveBeenCalledWith({
      email: "a@b.com",
      pendingGithubId: { $ne: null },
      pendingGithubLinkExpiresAt: { $gt: expect.any(Date) },
    });
  });

  it("reports a password account mid-link", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock({ passwordHash: "hashed" }) as never);
    expect(await getPendingGithubLink("a@b.com")).toEqual({ hasPassword: true });
  });

  it("reports a passwordless account mid-link, which needs the confirm-by-email form", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock({ passwordHash: null }) as never);
    expect(await getPendingGithubLink("a@b.com")).toEqual({ hasPassword: false });
  });

  // Registered-but-not-linking, expired, and no-such-account are all the
  // same null. Telling them apart is the oracle this closes.
  it("returns null when nothing matches, whatever the reason", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock(null) as never);
    expect(await getPendingGithubLink("nobody@b.com")).toBeNull();
    expect(await getPendingGithubLink("registered-but-idle@b.com")).toBeNull();
  });
});

describe("claimEmail", () => {
  it("creates a new user when the email is unclaimed", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    vi.mocked(UserModel.create).mockResolvedValue({ _id: "new-id" } as never);

    const result = await claimEmail("new@x.com", "Ada");

    expect(result.claimed).toBe(true);
    expect(UserModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ email: "new@x.com", name: "Ada" }),
    );
    expect(sendLoginLinkEmail).not.toHaveBeenCalled();
  });

  it("mints a hashed, expiring claim token bound to the new account", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    vi.mocked(UserModel.create).mockResolvedValue({ _id: "new-id" } as never);

    const result = await claimEmail("new@x.com", "Ada");

    expect(result.claimed && result.claimToken).toMatch(/^[0-9a-f]{64}$/);
    const created = vi.mocked(UserModel.create).mock.calls[0][0] as {
      onboardingClaimTokenHash: string;
      onboardingClaimTokenExpiresAt: Date;
    };
    // Only the hash is persisted, never the raw token the caller gets back.
    expect(created.onboardingClaimTokenHash).not.toBe(
      result.claimed ? result.claimToken : undefined,
    );
    expect(created.onboardingClaimTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(created.onboardingClaimTokenExpiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("never silently claims an email that already has an account — sends a real login link instead", async () => {
    const existing = { loginLinkLastSentAt: null, save: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(UserModel.findOne).mockResolvedValue(existing as never);

    const result = await claimEmail("taken@x.com", "Ada");

    expect(result.claimed).toBe(false);
    expect(UserModel.create).not.toHaveBeenCalled();
    expect(sendLoginLinkEmail).toHaveBeenCalledWith(
      "taken@x.com",
      expect.stringContaining("https://jovra.test/login-link?token="),
    );
  });
});

describe("consumeOnboardingClaimToken", () => {
  it("returns an error for an unknown or expired token", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(null as never);

    const result = await consumeOnboardingClaimToken("nope");

    expect(result).toEqual({ error: "Invalid or expired onboarding claim." });
  });

  it("matches on the token hash and expiry and clears both in the same query", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue({ _id: "u1" } as never);

    const result = await consumeOnboardingClaimToken("raw-token");

    expect(result).toEqual({ success: true, user: { _id: "u1" } });
    const [filter, update] = vi.mocked(UserModel.findOneAndUpdate).mock.calls[0];
    expect(filter).toEqual({
      onboardingClaimTokenHash: hashToken("raw-token"),
      onboardingClaimTokenExpiresAt: { $gt: expect.any(Date) },
    });
    expect(update).toEqual({
      $set: { onboardingClaimTokenHash: null, onboardingClaimTokenExpiresAt: null },
    });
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
