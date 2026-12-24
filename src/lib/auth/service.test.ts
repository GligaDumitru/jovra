import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/env", () => ({
  env: { APP_URL: "https://jovra.test", EMAIL_FROM: "x@jovra.test" },
}));
vi.mock("@/lib/email", () => ({
  sendVerificationEmail: vi.fn().mockResolvedValue(undefined),
  sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
  sendPasswordChangedEmail: vi.fn().mockResolvedValue(undefined),
  sendLoginLinkEmail: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/rate-limit", () => ({
  consumeAccountAttempt: vi.fn(),
  refundAccountAttempt: vi.fn(),
}));
vi.mock("@/lib/auth/github", () => ({ completePendingGithubLink: vi.fn() }));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));
vi.mock("@/models/User", () => ({
  UserModel: {
    findOne: vi.fn(),
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateOne: vi.fn(),
    create: vi.fn(),
    deleteOne: vi.fn(),
  },
}));

import { completePendingGithubLink } from "@/lib/auth/github";
import { logSecurityEvent } from "@/lib/auth/security-log";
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
import {
  sendLoginLinkEmail,
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "@/lib/email";
import { consumeAccountAttempt, refundAccountAttempt } from "@/lib/rate-limit";
import { UserModel } from "@/models/User";
import mongoose from "mongoose";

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

    const result = await registerUser(
      { email: "a@b.com", name: "Ada", password: "long-enough" },
      "fr",
    );

    expect(result).toEqual({
      error: "An account with this email already exists.",
      code: "email_taken",
    });
    expect(UserModel.create).not.toHaveBeenCalled();
  });

  it("creates a user with a hashed password and sends a verification email", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(UserModel.create).mockResolvedValue({ _id: "new-id" } as never);

    const result = await registerUser(
      { email: "a@b.com", name: "Ada", password: "long-enough" },
      "fr",
    );

    expect(result).toEqual({ success: true });
    const createArg = vi.mocked(UserModel.create).mock.calls[0][0] as {
      passwordHash: string;
      emailVerificationTokenHash: string;
    };
    expect(createArg.passwordHash).not.toBe("long-enough");
    expect(createArg.passwordHash.length).toBeGreaterThan(20);
    expect(sendVerificationEmail).toHaveBeenCalledWith(
      "a@b.com",
      expect.stringContaining("https://jovra.test/verify-email?token="),
      "fr",
    );
  });

  it("rolls back the created account when the verification email fails to send", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(UserModel.create).mockResolvedValue({ _id: "new-id" } as never);
    vi.mocked(sendVerificationEmail).mockRejectedValueOnce(new Error("delivery failed"));

    const result = await registerUser(
      { email: "a@b.com", name: "Ada", password: "long-enough" },
      "fr",
    );

    expect(result.error).toBe(
      "We couldn't send the verification email. Please try again in a moment.",
    );
    expect(UserModel.deleteOne).toHaveBeenCalledWith({ _id: "new-id" });
  });
});

describe("verifyEmailToken", () => {
  it("fails for an unknown or expired token", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(null as never);
    expect(await verifyEmailToken("bad-token")).toEqual({ success: false });
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  // One query matches the token and clears it, which is what stops two
  // requests at once from both using it.
  it("verifies the account and clears the token in the query that matches it", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue({ _id: "u1" } as never);

    expect(await verifyEmailToken("raw-token")).toEqual({ success: true });

    expect(UserModel.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      {
        emailVerificationTokenHash: hashToken("raw-token"),
        emailVerificationTokenExpiresAt: mongoose.trusted({ $gt: expect.any(Date) }),
      },
      {
        $set: {
          emailVerifiedAt: expect.any(Date),
          emailVerificationTokenHash: null,
          emailVerificationTokenExpiresAt: null,
        },
      },
    );
    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "email_verified",
      method: "verification_link",
      userId: "u1",
    });
  });
});

describe("requestPasswordReset", () => {
  it("resolves silently (no error, no email) when the account doesn't exist", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    await expect(requestPasswordReset("nobody@x.com", "fr")).resolves.toBeUndefined();
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("sets a reset token and sends the email for a real account", async () => {
    const user = { save: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await requestPasswordReset("a@b.com", "fr");

    expect(user.save).toHaveBeenCalled();
    expect(sendPasswordResetEmail).toHaveBeenCalledWith(
      "a@b.com",
      expect.stringContaining("https://jovra.test/reset-password?token="),
      "fr",
    );
  });

  it("never throws even if email delivery fails (would leak account existence)", async () => {
    const user = { save: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);
    vi.mocked(sendPasswordResetEmail).mockRejectedValueOnce(new Error("delivery failed"));

    await expect(requestPasswordReset("a@b.com", "fr")).resolves.toBeUndefined();
  });
});

describe("resetPassword", () => {
  const VERIFIED_AT = new Date("2020-01-01T00:00:00.000Z");

  // Resets the given account and returns the change made after the claim.
  async function reset(account: Record<string, unknown>) {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue({
      _id: "u1",
      email: "a@b.com",
      ...account,
    } as never);
    const result = await resetPassword({ token: "raw-token", password: "new-long-enough" }, "fr");
    expect(result).toEqual({ success: true });
    const [filter, update] = vi.mocked(UserModel.updateOne).mock.calls[0] as unknown as [
      object,
      { $set: Record<string, unknown>; $unset: object },
    ];
    expect(filter).toEqual({ _id: "u1" });
    return update;
  }

  it("changes nothing for an invalid or expired token", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(null as never);
    expect(await resetPassword({ token: "bad", password: "long-enough" }, "fr")).toEqual({
      error: "Invalid or expired reset link.",
      code: "invalid_reset_link",
    });
    expect(UserModel.updateOne).not.toHaveBeenCalled();
    expect(sendPasswordChangedEmail).not.toHaveBeenCalled();
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  it("claims the token in the query that matches it", async () => {
    await reset({ emailVerifiedAt: VERIFIED_AT });
    expect(UserModel.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      {
        passwordResetTokenHash: hashToken("raw-token"),
        passwordResetTokenExpiresAt: mongoose.trusted({ $gt: expect.any(Date) }),
      },
      { $set: { passwordResetTokenHash: null, passwordResetTokenExpiresAt: null } },
    );
  });

  it("replaces the password, ends sessions, drops every link and unlinks GitHub", async () => {
    const before = Date.now();
    const update = await reset({
      emailVerifiedAt: VERIFIED_AT,
      githubId: "gh-1",
      image: "https://avatars.test/1",
    });

    expect(update).toEqual({
      $set: {
        passwordHash: expect.any(String),
        sessionsValidFrom: expect.any(Date),
        emailVerificationTokenHash: null,
        emailVerificationTokenExpiresAt: null,
        passwordResetTokenHash: null,
        passwordResetTokenExpiresAt: null,
        loginLinkTokenHash: null,
        loginLinkTokenExpiresAt: null,
        onboardingClaimTokenHash: null,
        onboardingClaimTokenExpiresAt: null,
        pendingGithubId: null,
        pendingGithubImage: null,
        pendingGithubLinkExpiresAt: null,
        image: null,
      },
      // Removed, not null: null would collide on the unique index.
      $unset: { githubId: 1 },
    });
    expect((update.$set.sessionsValidFrom as Date).getTime()).toBeGreaterThanOrEqual(before);
    const { verifyPassword } = await import("@/lib/auth/password");
    expect(await verifyPassword("new-long-enough", update.$set.passwordHash as string)).toBe(true);
    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "password_reset",
      userId: "u1",
    });
  });

  // The reset link reached this inbox, the same proof the verification token
  // carries. Otherwise an account a stranger registered under this address
  // stays unusable for its real owner.
  it("marks an unverified account verified", async () => {
    const update = await reset({ emailVerifiedAt: null });
    expect(update.$set.emailVerifiedAt).toBeInstanceOf(Date);
    expect(update.$set).not.toHaveProperty("image");
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "email_verified",
      method: "password_reset",
      userId: "u1",
    });
  });

  it("tells the owner, with the time and a way to recover", async () => {
    const update = await reset({ emailVerifiedAt: VERIFIED_AT });
    expect(sendPasswordChangedEmail).toHaveBeenCalledExactlyOnceWith(
      "a@b.com",
      update.$set.sessionsValidFrom,
      "https://jovra.test/forgot-password",
      "fr",
    );
  });

  it("still succeeds when that email fails, logging neither the address nor the token", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(sendPasswordChangedEmail).mockRejectedValue(new Error("bounced: a@b.com"));

    await reset({ emailVerifiedAt: VERIFIED_AT });

    expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      "Failed to send the password changed email",
      "u1",
    );
    consoleError.mockRestore();
  });
});

describe("requestLoginLink", () => {
  it("creates a new user (passwordless signup) when the email has no account", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    const created = { loginLinkLastSentAt: null, save: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(UserModel.create).mockResolvedValue(created as never);

    await requestLoginLink("new@x.com", "fr");

    expect(UserModel.create).toHaveBeenCalledWith({ email: "new@x.com", name: "new" });
    expect(sendLoginLinkEmail).toHaveBeenCalledWith(
      "new@x.com",
      expect.stringContaining("https://jovra.test/login-link?token="),
      "fr",
    );
  });

  it("no-ops (doesn't resend) within the cooldown window", async () => {
    const user = {
      loginLinkLastSentAt: new Date(),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await requestLoginLink("a@b.com", "fr");

    expect(user.save).not.toHaveBeenCalled();
    expect(sendLoginLinkEmail).not.toHaveBeenCalled();
  });

  it("sends a fresh link once the cooldown has elapsed", async () => {
    const user = {
      loginLinkLastSentAt: new Date(Date.now() - 61_000),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    await requestLoginLink("a@b.com", "fr");

    expect(user.save).toHaveBeenCalled();
    expect(sendLoginLinkEmail).toHaveBeenCalled();
  });
});

describe("verifyLoginLinkToken", () => {
  function claims(account: Record<string, unknown> | null) {
    const user = account && { _id: "u1", email: "a@b.com", ...account };
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(user as never);
    vi.mocked(UserModel.updateOne).mockResolvedValue({ modifiedCount: 1 } as never);
    return user;
  }

  it("rejects when the token doesn't match any pending link (unknown or expired)", async () => {
    claims(null);
    expect(await verifyLoginLinkToken("bad-token", "fr")).toEqual({
      error: "Invalid or expired link.",
      code: "invalid_login_link",
    });
    expect(completePendingGithubLink).not.toHaveBeenCalled();
  });

  it("claims the token in the query that matches it", async () => {
    const user = claims({ emailVerifiedAt: new Date() });

    expect(await verifyLoginLinkToken("raw-token", "fr")).toEqual({ success: true, user });

    expect(UserModel.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      {
        loginLinkTokenHash: hashToken("raw-token"),
        loginLinkTokenExpiresAt: mongoose.trusted({ $gt: expect.any(Date) }),
      },
      { $set: { loginLinkTokenHash: null, loginLinkTokenExpiresAt: null } },
    );
  });

  // Account pre-hijacking: anyone can register an address they don't own,
  // which stores their password on an unverified account, and claimEmail
  // signs its visitor straight in to one. When the real owner later proves
  // the inbox with a magic link, neither the stranger's password nor their
  // session may survive it.
  it("verifies an unverified account, dropping its password and sessions", async () => {
    claims({ emailVerifiedAt: null, passwordHash: "never-chosen-by-the-owner" });

    await verifyLoginLinkToken("good-token", "fr");

    // Filtered, so an account its own link verified meanwhile is left alone.
    expect(UserModel.updateOne).toHaveBeenCalledExactlyOnceWith(
      { _id: "u1", emailVerifiedAt: null },
      {
        $set: {
          emailVerifiedAt: expect.any(Date),
          passwordHash: null,
          emailVerificationTokenHash: null,
          emailVerificationTokenExpiresAt: null,
          sessionsValidFrom: expect.any(Date),
        },
      },
    );
    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "email_verified",
      method: "login_link",
      userId: "u1",
    });
  });

  it("logs no verification when the account was verified in the meantime", async () => {
    claims({ emailVerifiedAt: null });
    vi.mocked(UserModel.updateOne).mockResolvedValue({ modifiedCount: 0 } as never);
    expect(await verifyLoginLinkToken("good-token", "fr")).toMatchObject({ success: true });
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  // The mirror case: on a verified account the password is the owner's, and
  // an ordinary sign-in must not end their other sessions.
  it("leaves the password and sessions of a verified account alone", async () => {
    claims({ emailVerifiedAt: new Date("2020-01-01T00:00:00.000Z"), passwordHash: "owners" });
    await verifyLoginLinkToken("good-token", "fr");
    expect(UserModel.updateOne).not.toHaveBeenCalled();
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  // A passwordless account can never complete GitHub linking through
  // linkGithubAccount (no password to verify) — clicking this magic link
  // is its own proof of the same inbox ownership, so it completes any
  // still-pending link as a side effect instead of leaving it to expire.
  // Whether there is one to complete is completePendingGithubLink's call.
  it.each([true, false])(
    "signs in after trying to complete a pending GitHub link (linked: %s)",
    async (linked) => {
      const user = claims({ emailVerifiedAt: null, pendingGithubId: "gh-123" });
      vi.mocked(completePendingGithubLink).mockResolvedValue(linked);

      expect(await verifyLoginLinkToken("good-token", "fr")).toEqual({ success: true, user });

      expect(completePendingGithubLink).toHaveBeenCalledExactlyOnceWith(user, "magic_link", "fr");
      // It only links an account already saved as verified.
      expect(vi.mocked(UserModel.updateOne).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(completePendingGithubLink).mock.invocationCallOrder[0],
      );
    },
  );

  it("still signs in when completing the GitHub link throws, logging only the error name", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const user = claims({ emailVerifiedAt: new Date(), pendingGithubId: "gh-123" });
    vi.mocked(completePendingGithubLink).mockRejectedValue(new Error("failed for a@b.com"));

    expect(await verifyLoginLinkToken("good-token", "fr")).toEqual({ success: true, user });

    expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      "Failed to complete a pending GitHub link",
      "Error",
    );
    consoleError.mockRestore();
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
      emailVerifiedAt: mongoose.trusted({ $ne: null }),
      pendingGithubId: mongoose.trusted({ $ne: null }),
      pendingGithubLinkExpiresAt: mongoose.trusted({ $gt: expect.any(Date) }),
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

    const result = await claimEmail("new@x.com", "Ada", "fr");

    expect(result.claimed).toBe(true);
    expect(UserModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ email: "new@x.com", name: "Ada" }),
    );
    expect(sendLoginLinkEmail).not.toHaveBeenCalled();
  });

  it("mints a hashed, expiring claim token bound to the new account", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    vi.mocked(UserModel.create).mockResolvedValue({ _id: "new-id" } as never);

    const result = await claimEmail("new@x.com", "Ada", "fr");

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

    const result = await claimEmail("taken@x.com", "Ada", "fr");

    expect(result.claimed).toBe(false);
    expect(UserModel.create).not.toHaveBeenCalled();
    expect(sendLoginLinkEmail).toHaveBeenCalledWith(
      "taken@x.com",
      expect.stringContaining("https://jovra.test/login-link?token="),
      "fr",
    );
  });
});

describe("consumeOnboardingClaimToken", () => {
  it("returns an error for an unknown or expired token", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(null as never);

    const result = await consumeOnboardingClaimToken("nope");

    expect(result).toEqual({
      error: "Invalid or expired onboarding claim.",
      code: "invalid_claim",
    });
  });

  it("matches on the token hash and expiry and clears both in the same query", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue({ _id: "u1" } as never);

    const result = await consumeOnboardingClaimToken("raw-token");

    expect(result).toEqual({ success: true, user: { _id: "u1" } });
    const [filter, update] = vi.mocked(UserModel.findOneAndUpdate).mock.calls[0];
    expect(filter).toEqual({
      onboardingClaimTokenHash: hashToken("raw-token"),
      onboardingClaimTokenExpiresAt: mongoose.trusted({ $gt: expect.any(Date) }),
    });
    expect(update).toEqual({
      $set: { onboardingClaimTokenHash: null, onboardingClaimTokenExpiresAt: null },
    });
  });
});

describe("linkGithubAccount", () => {
  const EXPIRED = {
    error: "That linking request has expired. Try signing in with GitHub again.",
    code: "no_pending_link",
  };

  function allowAttempt(allowed: boolean) {
    vi.mocked(consumeAccountAttempt).mockResolvedValue({
      allowed,
      limit: 20,
      remaining: 0,
      retryAfterSeconds: 900,
    });
  }

  async function pendingUser(password: string | null) {
    const { hashPassword } = await import("@/lib/auth/password");
    return {
      _id: { toString: () => "u1" },
      passwordHash: password ? await hashPassword(password) : null,
      pendingGithubId: "gh-1",
    };
  }

  beforeEach(() => {
    allowAttempt(true);
  });

  // The query is the control: an account with no unexpired link under way
  // is never loaded, so there is no password to compare and no difference
  // between a right one, a wrong one and an unregistered address.
  it("answers every address with no pending link the same, without spending its budget", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);

    expect(
      await linkGithubAccount({ email: "a@b.com", password: "correct-password" }, "fr"),
    ).toEqual(EXPIRED);

    expect(UserModel.findOne).toHaveBeenCalledExactlyOnceWith({
      email: "a@b.com",
      emailVerifiedAt: mongoose.trusted({ $ne: null }),
      pendingGithubId: mongoose.trusted({ $ne: null }),
      pendingGithubLinkExpiresAt: mongoose.trusted({ $gt: expect.any(Date) }),
    });
    expect(consumeAccountAttempt).not.toHaveBeenCalled();
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  it("refuses the right password once the account's budget is spent", async () => {
    allowAttempt(false);
    const user = await pendingUser("correct-password");
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    const result = await linkGithubAccount(
      { email: "a@b.com", password: "correct-password" },
      "fr",
    );

    expect(result).toMatchObject({ code: "rate_limited" });
    expect(completePendingGithubLink).not.toHaveBeenCalled();
    expect(refundAccountAttempt).not.toHaveBeenCalled();
  });

  it.each([
    ["an incorrect password", "correct-password", "wrong_password"],
    ["an account with no password", null, "unusable_account"],
  ])("rejects %s, keeps the charge and logs it", async (_case, stored, reason) => {
    const user = await pendingUser(stored);
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);

    expect(await linkGithubAccount({ email: "a@b.com", password: "wrong" }, "fr")).toMatchObject({
      error: "Incorrect password.",
    });

    expect(completePendingGithubLink).not.toHaveBeenCalled();
    expect(refundAccountAttempt).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "sign_in_failed",
      provider: "credentials",
      reason,
      userId: "u1",
    });
  });

  it("links the account and refunds the attempt on success", async () => {
    const user = await pendingUser("correct-password");
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);
    vi.mocked(completePendingGithubLink).mockResolvedValue(true);

    const result = await linkGithubAccount(
      { email: "a@b.com", password: "correct-password" },
      "fr",
    );

    expect(result).toEqual({ success: true });
    expect(completePendingGithubLink).toHaveBeenCalledExactlyOnceWith(user, "password", "fr");
    expect(refundAccountAttempt).toHaveBeenCalledWith("a@b.com");
  });

  it("answers as expired, and refunds, when the link went away while the password was checked", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(
      (await pendingUser("correct-password")) as never,
    );
    vi.mocked(completePendingGithubLink).mockResolvedValue(false);

    expect(
      await linkGithubAccount({ email: "a@b.com", password: "correct-password" }, "fr"),
    ).toEqual(EXPIRED);
    expect(refundAccountAttempt).toHaveBeenCalledWith("a@b.com");
  });
});

// Spec 0011, AC-6: a delivery error can quote the address it failed on; the
// three email failure logs keep only the error's name.
describe("email failure logs", () => {
  const leaky = () => new TypeError("could not deliver to a@b.com");

  function expectNoAddressLogged(consoleError: ReturnType<typeof vi.spyOn>) {
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0][1]).toBe("TypeError");
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("a@b.com");
    consoleError.mockRestore();
  }

  it("registration logs the error name only", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock(null) as never);
    vi.mocked(UserModel.create).mockResolvedValue({ _id: "new-id" } as never);
    vi.mocked(sendVerificationEmail).mockRejectedValueOnce(leaky());

    await registerUser({ email: "a@b.com", name: "Ada", password: "long-enough" }, "fr");

    expectNoAddressLogged(consoleError);
  });

  it("a password reset request logs the error name only", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const user = { save: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);
    vi.mocked(sendPasswordResetEmail).mockRejectedValueOnce(leaky());

    await requestPasswordReset("a@b.com", "fr");

    expectNoAddressLogged(consoleError);
  });

  it("a login link request logs the error name only", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const user = { loginLinkLastSentAt: null, save: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);
    vi.mocked(sendLoginLinkEmail).mockRejectedValueOnce(leaky());

    await requestLoginLink("a@b.com", "fr");

    expectNoAddressLogged(consoleError);
  });

  it("logs 'unknown' for a thrown value that is not an Error", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const user = { save: vi.fn().mockResolvedValue(undefined) };
    vi.mocked(UserModel.findOne).mockResolvedValue(user as never);
    vi.mocked(sendPasswordResetEmail).mockRejectedValueOnce("a@b.com bounced");

    await requestPasswordReset("a@b.com", "fr");

    expect(consoleError.mock.calls[0][1]).toBe("unknown");
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("a@b.com");
    consoleError.mockRestore();
  });
});

// Spec 0011, AC-5: every claim is one findOneAndUpdate that matches the hash
// and a live expiry, clears both fields, and hands back the pre claim account.
describe("token claims", () => {
  const claims = [
    ["emailVerificationToken", () => verifyEmailToken("raw-token")],
    [
      "passwordResetToken",
      () => resetPassword({ token: "raw-token", password: "long-enough" }, "fr"),
    ],
    ["onboardingClaimToken", () => consumeOnboardingClaimToken("raw-token")],
    ["loginLinkToken", () => verifyLoginLinkToken("raw-token", "fr")],
  ] as const;

  it.each(claims)("%s: claims in one write and reads nothing first", async (field, run) => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(null as never);

    await run();

    expect(UserModel.findOneAndUpdate).toHaveBeenCalledTimes(1);
    const [filter, update, options] = vi.mocked(UserModel.findOneAndUpdate).mock.calls[0];
    expect(filter).toEqual({
      [`${field}Hash`]: hashToken("raw-token"),
      [`${field}ExpiresAt`]: mongoose.trusted({ $gt: expect.any(Date) }),
    });
    expect(update).toMatchObject({ $set: { [`${field}Hash`]: null, [`${field}ExpiresAt`]: null } });
    // The default `new: false`: the caller sees the account before the claim.
    expect(options).toBeUndefined();
    expect(UserModel.findOne).not.toHaveBeenCalled();
    expect(UserModel.updateOne).not.toHaveBeenCalled();
  });

  it("an expired or already used token matches nothing and claims nothing", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(null as never);
    expect(await verifyEmailToken("used")).toEqual({ success: false });
    const [filter] = vi.mocked(UserModel.findOneAndUpdate).mock.calls[0];
    // The expiry is a live bound at call time, so an expired token never matches.
    const bound = (filter as unknown as { emailVerificationTokenExpiresAt: { $gt: Date } })
      .emailVerificationTokenExpiresAt.$gt;
    expect(bound.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("applies the extra fields in the same write as the clear", async () => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue({ _id: "u1" } as never);
    await verifyEmailToken("raw-token");
    const [, update] = vi.mocked(UserModel.findOneAndUpdate).mock.calls[0];
    expect(update).toEqual({
      $set: {
        emailVerifiedAt: expect.any(Date),
        emailVerificationTokenHash: null,
        emailVerificationTokenExpiresAt: null,
      },
    });
  });

  it("two parallel claims of one token: only the first gets the account", async () => {
    vi.mocked(UserModel.findOneAndUpdate)
      .mockResolvedValueOnce({ _id: "u1" } as never)
      .mockResolvedValueOnce(null as never);
    const [first, second] = await Promise.all([
      verifyEmailToken("raw-token"),
      verifyEmailToken("raw-token"),
    ]);
    expect([first, second]).toEqual([{ success: true }, { success: false }]);
  });
});

// Spec 0011, AC-9: the three invalid token results carry a code, so the
// actions choose their own translated text; the English `error` stays.
describe("invalid token codes", () => {
  it.each([
    [
      () => resetPassword({ token: "t", password: "long-enough" }, "fr"),
      "Invalid or expired reset link.",
      "invalid_reset_link",
    ],
    [
      () => consumeOnboardingClaimToken("t"),
      "Invalid or expired onboarding claim.",
      "invalid_claim",
    ],
    [() => verifyLoginLinkToken("t", "fr"), "Invalid or expired link.", "invalid_login_link"],
  ] as const)("%#: returns the code beside the unchanged error", async (run, error, code) => {
    vi.mocked(UserModel.findOneAndUpdate).mockResolvedValue(null as never);
    expect(await run()).toEqual({ error, code });
  });
});
