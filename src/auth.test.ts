import { beforeEach, describe, expect, it, vi } from "vitest";

// The real "next-auth" package pulls in next/server, which isn't importable
// outside a real Next.js process (see src/lib/auth/service.test.ts's own
// note on this). Rather than skip this file's real business logic (GitHub
// account-linking handoff, credentials authorize(), jwt/session
// enrichment), mock the NextAuth()/Credentials() factories to capture the
// config object they're called with, then exercise its callbacks/providers
// directly — the same logic Auth.js would invoke at request time.
vi.mock("next-auth", () => ({
  default: vi.fn((config: unknown) => config),
  CredentialsSignin: class CredentialsSignin extends Error {},
}));
vi.mock("next-auth/providers/credentials", () => ({
  default: vi.fn((config: unknown) => config),
}));
vi.mock("next-auth/providers/github", () => ({
  default: vi.fn((options: object) => ({ id: "github", ...options })),
}));
vi.mock("@/lib/auth/github", () => ({
  fetchGithubProfile: vi.fn(),
  resolveGithubSignIn: vi.fn(),
}));
vi.mock("@/lib/auth/password", () => ({ hashPassword: vi.fn(), verifyPassword: vi.fn() }));
vi.mock("@/lib/auth/service", () => ({
  verifyLoginLinkToken: vi.fn(),
  consumeOnboardingClaimToken: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn(), isDatabaseUnreachable: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  consumeAccountAttempt: vi.fn(),
  consumeRateLimitForIp: vi.fn(),
  refundAccountAttempt: vi.fn(),
  refundRateLimitForIp: vi.fn(),
}));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));
// The reader's language, passed to the services that send an email.
vi.mock("@/lib/i18n/ui-locale", () => ({ getUiLocale: vi.fn(async () => "fr") }));
vi.mock("@/lib/env", () => ({ env: { AUTH_SECRET: "test-secret" } }));
vi.mock("@/models/User", () => ({
  UserModel: { exists: vi.fn(), findOne: vi.fn() },
}));

import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";

import { fetchGithubProfile, resolveGithubSignIn } from "@/lib/auth/github";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { logSecurityEvent } from "@/lib/auth/security-log";
import { consumeOnboardingClaimToken, verifyLoginLinkToken } from "@/lib/auth/service";
import { connectToDatabase, isDatabaseUnreachable } from "@/lib/db";
import {
  consumeAccountAttempt,
  consumeRateLimitForIp,
  refundAccountAttempt,
  refundRateLimitForIp,
} from "@/lib/rate-limit";
import { UserModel } from "@/models/User";

// Session checks refuse an id that is not a MongoDB one, so these are real.
const USER_ID = "65f000000000000000000001";
const DAY_MS = 24 * 60 * 60 * 1000;

function queryMock(resolvedValue: unknown) {
  return { lean: vi.fn().mockResolvedValue(resolvedValue) };
}

async function loadConfig() {
  await import("@/auth");
  const config = vi.mocked(NextAuth).mock.calls[0][0] as unknown as {
    session: { strategy: string; maxAge: number };
    providers: Array<{ id?: string; authorize?: (raw: unknown) => Promise<unknown> }>;
    callbacks: {
      signIn: (args: { user: never; account: never; profile?: unknown }) => Promise<unknown>;
      jwt: (args: {
        token: Record<string, unknown>;
        user: never;
        account?: { provider: string; providerAccountId?: string };
      }) => Promise<unknown>;
      session: (args: {
        session: Record<string, unknown>;
        token: Record<string, unknown>;
      }) => Promise<unknown>;
    };
  };
  return config;
}

beforeEach(() => {
  vi.resetAllMocks();
  // Reset first: the limiter defaults to "allowed" for every spec that
  // isn't about rate limiting.
  // Stands in for the decoy hash the provider compares against on the
  // paths that have no stored hash of their own.
  vi.mocked(hashPassword).mockResolvedValue(`$2b$12$${"x".repeat(53)}`);
  const allowed = { allowed: true, limit: 100, remaining: 99, retryAfterSeconds: 0 };
  vi.mocked(consumeRateLimitForIp).mockResolvedValue(allowed);
  vi.mocked(consumeAccountAttempt).mockResolvedValue(allowed);
  // The password did not change while it was being checked.
  vi.mocked(UserModel.exists).mockResolvedValue({ _id: USER_ID } as never);
  vi.resetModules();
});

describe("password credentials provider", () => {
  it("returns null for malformed input", async () => {
    const config = await loadConfig();
    const result = await config.providers[1].authorize?.({ email: "not-an-email", password: "x" });
    expect(result).toBeNull();
  });

  it("returns null when no user exists", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    const config = await loadConfig();
    const result = await config.providers[1].authorize?.({
      email: "a@b.com",
      password: "correct-password",
    });
    expect(result).toBeNull();
  });

  it("returns null when the user has no password set (e.g. GitHub-only account)", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({
      _id: { toString: () => "u1" },
      passwordHash: null,
      emailVerifiedAt: new Date(),
    } as never);
    const config = await loadConfig();
    const result = await config.providers[1].authorize?.({
      email: "a@b.com",
      password: "correct-password",
    });
    expect(result).toBeNull();
  });

  it("returns null when the email isn't verified", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({
      _id: { toString: () => "u1" },
      passwordHash: "hash",
      emailVerifiedAt: null,
    } as never);
    const config = await loadConfig();
    const result = await config.providers[1].authorize?.({
      email: "a@b.com",
      password: "correct-password",
    });
    expect(result).toBeNull();
  });

  it("returns null on a wrong password", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({
      _id: { toString: () => "u1" },
      passwordHash: "hash",
      emailVerifiedAt: new Date(),
    } as never);
    vi.mocked(verifyPassword).mockResolvedValue(false);
    const config = await loadConfig();
    const result = await config.providers[1].authorize?.({ email: "a@b.com", password: "wrong" });
    expect(result).toBeNull();
  });

  it("returns the user on a correct password", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({
      _id: { toString: () => "u1" },
      email: "a@b.com",
      name: "Ana",
      passwordHash: "hash",
      emailVerifiedAt: new Date(),
    } as never);
    vi.mocked(verifyPassword).mockResolvedValue(true);
    const config = await loadConfig();
    const result = await config.providers[1].authorize?.({
      email: "a@b.com",
      password: "correct-password",
    });
    expect(result).toEqual({
      id: "u1",
      email: "a@b.com",
      name: "Ana",
      provedAt: expect.any(Number),
    });
  });

  // A reset can land while bcrypt is still comparing the old password.
  describe("when the password is reset during the check", () => {
    const account = {
      _id: { toString: () => USER_ID },
      email: "a@b.com",
      name: "Ana",
      passwordHash: "old-hash",
      emailVerifiedAt: new Date(),
    };

    it("refuses the old password, keeping the charge", async () => {
      vi.mocked(UserModel.findOne).mockResolvedValue(account as never);
      vi.mocked(verifyPassword).mockResolvedValue(true);
      vi.mocked(UserModel.exists).mockResolvedValue(null as never);
      const config = await loadConfig();

      expect(
        await config.providers[1].authorize?.({ email: "a@b.com", password: "old-password" }),
      ).toBeNull();

      expect(UserModel.exists).toHaveBeenCalledWith({ _id: account._id, passwordHash: "old-hash" });
      expect(refundAccountAttempt).not.toHaveBeenCalled();
    });

    // A database failure during the recheck must not count as a pass.
    it("signs nobody in when the second look at the account fails", async () => {
      vi.mocked(UserModel.findOne).mockResolvedValue(account as never);
      vi.mocked(verifyPassword).mockResolvedValue(true);
      vi.mocked(UserModel.exists).mockRejectedValue(new Error("database down"));
      const config = await loadConfig();

      await expect(
        config.providers[1].authorize?.({ email: "a@b.com", password: "old-password" }),
      ).rejects.toThrow("database down");

      expect(refundRateLimitForIp).not.toHaveBeenCalled();
      expect(refundAccountAttempt).not.toHaveBeenCalled();
    });

    it("dates the session from before the check, and keeps that date out of the token", async () => {
      const provedAt = Date.now() - 250;
      vi.mocked(UserModel.findOne).mockReturnValue(queryMock(account) as never);
      const config = await loadConfig();

      const token = await config.callbacks.jwt({
        token: {},
        user: { id: USER_ID, email: "a@b.com", name: "Ana", provedAt } as never,
        account: { provider: "credentials" },
      });

      expect(token).toMatchObject({ authAt: provedAt });
      expect(token).not.toHaveProperty("provedAt");
    });

    it("issues no session when only the date of the reset gives it away", async () => {
      vi.useFakeTimers();
      try {
        vi.mocked(UserModel.findOne).mockResolvedValueOnce(account as never);
        vi.mocked(verifyPassword).mockImplementation(async () => {
          vi.advanceTimersByTime(250);
          return true;
        });
        const config = await loadConfig();
        const user = await config.providers[1].authorize?.({
          email: "a@b.com",
          password: "old-password",
        });

        expect(user).not.toBeNull();

        // The reset's date falls inside those 250 ms.
        vi.mocked(UserModel.findOne).mockReturnValue(
          queryMock({ ...account, sessionsValidFrom: new Date(Date.now() - 100) }) as never,
        );
        expect(
          await config.callbacks.jwt({
            token: {},
            user: user as never,
            account: { provider: "credentials" },
          }),
        ).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

// Credential stuffing is the attack on this provider specifically.
describe("password provider rate limiting", () => {
  const refused = { allowed: false, limit: 20, remaining: 0, retryAfterSeconds: 900 };

  it("refuses an over-limit address without touching the account or its budget", async () => {
    vi.mocked(consumeRateLimitForIp).mockResolvedValue(refused);

    const config = await loadConfig();
    await expect(
      config.providers[1].authorize?.({ email: "a@b.com", password: "hunter2" }),
    ).rejects.toMatchObject({ code: "rate_limited" });

    expect(consumeAccountAttempt).not.toHaveBeenCalled();
    expect(UserModel.findOne).not.toHaveBeenCalled();
    expect(verifyPassword).not.toHaveBeenCalled();
  });

  // Before the lookup, so the refusal is the same whether or not the
  // account exists, and even the right password is not compared.
  it("refuses an over-limit account before looking it up, and keeps the address charge", async () => {
    vi.mocked(consumeAccountAttempt).mockResolvedValue(refused);

    const config = await loadConfig();
    await expect(
      config.providers[1].authorize?.({ email: "a@b.com", password: "correct" }),
    ).rejects.toMatchObject({ code: "rate_limited" });

    expect(consumeRateLimitForIp).toHaveBeenCalledWith("auth-attempt");
    expect(refundRateLimitForIp).not.toHaveBeenCalled();
    expect(UserModel.findOne).not.toHaveBeenCalled();
    expect(verifyPassword).not.toHaveBeenCalled();
  });

  // Only failures cost budget. Charging successful sign-ins would lock out
  // the legitimate case — a shared office address, or this project's own
  // e2e suite — long before it inconvenienced anyone guessing.
  it("keeps the reserved attempt for a wrong password", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({
      _id: { toString: () => "u1" },
      email: "a@b.com",
      passwordHash: "hash",
      emailVerifiedAt: new Date(),
    } as never);
    vi.mocked(verifyPassword).mockResolvedValue(false);

    const config = await loadConfig();
    await config.providers[1].authorize?.({ email: "a@b.com", password: "wrong" });

    expect(consumeRateLimitForIp).toHaveBeenCalledWith("auth-attempt");
    expect(refundRateLimitForIp).not.toHaveBeenCalled();
    expect(refundAccountAttempt).not.toHaveBeenCalled();
  });

  it("keeps the reserved attempt for an unknown account", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);

    const config = await loadConfig();
    await config.providers[1].authorize?.({ email: "nobody@b.com", password: "whatever" });

    expect(consumeRateLimitForIp).toHaveBeenCalledWith("auth-attempt");
    expect(refundRateLimitForIp).not.toHaveBeenCalled();
    expect(refundAccountAttempt).not.toHaveBeenCalled();
  });

  // Reserved then given back, rather than checked then charged: a check
  // first would let concurrent attempts all pass while the count is low.
  it("refunds the reserved attempt on a successful sign-in", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({
      _id: { toString: () => "u1" },
      email: "a@b.com",
      name: "Ana",
      passwordHash: "hash",
      emailVerifiedAt: new Date(),
    } as never);
    vi.mocked(verifyPassword).mockResolvedValue(true);

    const config = await loadConfig();
    const result = await config.providers[1].authorize?.({
      email: "a@b.com",
      password: "correct",
    });

    expect(result).toEqual({
      id: "u1",
      email: "a@b.com",
      name: "Ana",
      provedAt: expect.any(Number),
    });
    expect(refundRateLimitForIp).toHaveBeenCalledWith("auth-attempt");
    expect(refundAccountAttempt).toHaveBeenCalledWith("a@b.com");
  });
});

describe("security events", () => {
  it("logs a wrong password with the user id only", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({
      _id: { toString: () => "u1" },
      passwordHash: "hash",
      emailVerifiedAt: new Date(),
    } as never);
    vi.mocked(verifyPassword).mockResolvedValue(false);

    const config = await loadConfig();
    await config.providers[1].authorize?.({ email: "a@b.com", password: "wrong" });

    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "sign_in_failed",
      provider: "credentials",
      reason: "wrong_password",
      userId: "u1",
    });
  });

  it("logs an unknown account without an id", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);

    const config = await loadConfig();
    await config.providers[1].authorize?.({ email: "nobody@b.com", password: "whatever" });

    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "sign_in_failed",
      provider: "credentials",
      reason: "unusable_account",
      userId: undefined,
    });
  });

  it.each([
    ["login-link", 2],
    ["onboarding-claim", 3],
  ])("logs a refused %s token, without the token", async (provider, index) => {
    vi.mocked(verifyLoginLinkToken).mockResolvedValue({
      error: "Invalid or expired link.",
      code: "invalid_login_link",
    });
    vi.mocked(consumeOnboardingClaimToken).mockResolvedValue({
      error: "Invalid or expired onboarding claim.",
      code: "invalid_claim",
    });

    const config = await loadConfig();
    await config.providers[index].authorize?.({ token: "stale-token" });

    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "sign_in_failed",
      provider,
      reason: "invalid_token",
    });
  });

  it("logs a sign in once, and not on later session checks", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(
      queryMock({ _id: { toString: () => "u1" }, name: "Ana", email: "a@b.com" }) as never,
    );
    const config = await loadConfig();

    await config.callbacks.jwt({
      token: {},
      user: { id: "u1", email: "a@b.com" } as never,
      account: { provider: "credentials" },
    });
    await config.callbacks.jwt({
      token: { sub: USER_ID, authAt: Date.now() },
      user: undefined as never,
    });

    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "sign_in",
      provider: "credentials",
      userId: "u1",
    });
  });
});

describe("login-link credentials provider", () => {
  it("returns null when no token is given", async () => {
    const config = await loadConfig();
    const result = await config.providers[2].authorize?.({});
    expect(result).toBeNull();
  });

  it("returns null when verifyLoginLinkToken reports an error", async () => {
    vi.mocked(verifyLoginLinkToken).mockResolvedValue({
      error: "Invalid or expired link.",
      code: "invalid_login_link",
    });
    const config = await loadConfig();
    const result = await config.providers[2].authorize?.({ token: "bad-token" });
    expect(result).toBeNull();
  });

  it("returns the user on a valid token", async () => {
    vi.mocked(verifyLoginLinkToken).mockResolvedValue({
      success: true,
      user: { _id: { toString: () => "u1" }, email: "a@b.com", name: "Ana" },
    } as never);
    const config = await loadConfig();
    const result = await config.providers[2].authorize?.({ token: "good-token" });
    expect(result).toEqual({ id: "u1", email: "a@b.com", name: "Ana" });
    // In the reader's language: completing a pending GitHub link mails them.
    expect(verifyLoginLinkToken).toHaveBeenCalledExactlyOnceWith("good-token", "fr");
  });
});

describe("onboarding-claim credentials provider", () => {
  it("returns null when no token is given", async () => {
    const config = await loadConfig();
    const result = await config.providers[3].authorize?.({});
    expect(result).toBeNull();
  });

  // The callback route is public: an email is not a credential here.
  it("ignores a submitted email entirely — no token, no session", async () => {
    const config = await loadConfig();
    const result = await config.providers[3].authorize?.({ email: "victim@b.com" });
    expect(result).toBeNull();
    expect(consumeOnboardingClaimToken).not.toHaveBeenCalled();
    expect(UserModel.findOne).not.toHaveBeenCalled();
  });

  it("returns null for an invalid, expired or already-consumed token", async () => {
    vi.mocked(consumeOnboardingClaimToken).mockResolvedValue({
      error: "Invalid or expired onboarding claim.",
    } as never);
    const config = await loadConfig();
    const result = await config.providers[3].authorize?.({ token: "stale-token" });
    expect(result).toBeNull();
  });

  it("returns the account the consumed claim token was bound to", async () => {
    vi.mocked(consumeOnboardingClaimToken).mockResolvedValue({
      success: true,
      user: { _id: { toString: () => "u1" }, email: "a@b.com", name: "Ana" },
    } as never);
    const config = await loadConfig();
    const result = await config.providers[3].authorize?.({ token: "good-token" });
    expect(consumeOnboardingClaimToken).toHaveBeenCalledWith("good-token");
    expect(result).toEqual({ id: "u1", email: "a@b.com", name: "Ana" });
  });
});

describe("signIn callback", () => {
  it("allows non-GitHub providers through unconditionally", async () => {
    const config = await loadConfig();
    const result = await config.callbacks.signIn({
      user: { email: "a@b.com" } as never,
      account: { provider: "credentials" } as never,
    });
    expect(result).toBe(true);
  });

  it("asks GitHub for the profile through the verified email lookup", async () => {
    vi.mocked(GitHub).mockImplementation(((options: object) => options) as never);
    const config = await loadConfig();
    expect(config.providers[0]).toEqual({ userinfo: { request: fetchGithubProfile } });
  });

  it.each([
    [{ emailLookupFailed: true }, true],
    [{}, false],
  ])("leaves the GitHub decision to resolveGithubSignIn (%o)", async (profile, failed) => {
    vi.mocked(resolveGithubSignIn).mockResolvedValue("/login?error=x");
    const config = await loadConfig();

    const result = await config.callbacks.signIn({
      user: { name: "Ana" } as never,
      account: { provider: "github", providerAccountId: "gh1" } as never,
      profile,
    });

    expect(result).toBe("/login?error=x");
    expect(resolveGithubSignIn).toHaveBeenCalledExactlyOnceWith(
      {
        githubId: "gh1",
        email: null,
        name: "Ana",
        image: null,
        emailLookupFailed: failed,
      },
      "fr",
    );
  });
});

describe("jwt callback", () => {
  it("sets token.sub and seeds name/email/picture from the DB user at sign-in", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(
      queryMock({
        _id: { toString: () => "db-id" },
        name: "Ana",
        email: "a@b.com",
        image: "pic.png",
      }) as never,
    );
    const config = await loadConfig();
    const token = await config.callbacks.jwt({
      token: { sub: "old" },
      user: { id: "u1", email: "a@b.com" } as never,
    });
    expect(token).toEqual({
      sub: "db-id",
      name: "Ana",
      email: "a@b.com",
      picture: "pic.png",
      // Stamped only on the sign-in call — see the revocation tests below.
      authAt: expect.any(Number),
    });
  });

  // No client-side SessionProvider/useSession() anywhere in this app, so
  // there's no update()-trigger to refresh a stale token after a profile
  // edit (updateNameAction) — re-reading by token.sub on every check is
  // the fix. This is the behavior that closes the real bug: the header
  // showing an old name after /account saved a new one.
  it("re-reads current name/email/picture from the DB by token.sub on subsequent requests (no user present)", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(
      queryMock({
        _id: { toString: () => USER_ID },
        name: "Renamed Later",
        email: "a@b.com",
        image: null,
      }) as never,
    );
    const config = await loadConfig();
    const authAt = Date.now() - DAY_MS;
    const token = await config.callbacks.jwt({
      token: { sub: USER_ID, authAt, name: "Stale Name", email: "a@b.com" },
      user: undefined as never,
    });
    expect(UserModel.findOne).toHaveBeenCalledWith({ _id: USER_ID });
    expect(token).toEqual({
      sub: USER_ID,
      name: "Renamed Later",
      email: "a@b.com",
      picture: null,
      // Never moved forward by a visit, or the 90 day cap would mean nothing.
      authAt,
    });
  });

  // GitHub can report an address that belongs to another Jovra account, so
  // looking a sign-in up by email would open the wrong one.
  it("finds a GitHub sign-in by its GitHub id, never by email", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(
      queryMock({ _id: { toString: () => "u1" }, name: "Ana", email: "ana@b.com" }) as never,
    );
    const config = await loadConfig();

    const token = await config.callbacks.jwt({
      token: { sub: "random-uuid" },
      user: { id: "random-uuid", email: "someone-else@b.com" } as never,
      account: { provider: "github", providerAccountId: "gh1" },
    });

    expect(UserModel.findOne).toHaveBeenCalledExactlyOnceWith({ githubId: "gh1" });
    expect(token).toMatchObject({ sub: "u1", email: "ana@b.com" });
  });

  it("finds every other sign-in by the id its provider returned", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(
      queryMock({ _id: { toString: () => "u1" }, name: "Ana", email: "a@b.com" }) as never,
    );
    const config = await loadConfig();

    await config.callbacks.jwt({
      token: {},
      user: { id: "u1", email: "a@b.com" } as never,
      account: { provider: "login-link", providerAccountId: "u1" },
    });

    expect(UserModel.findOne).toHaveBeenCalledExactlyOnceWith({ _id: "u1" });
  });
});

// Sessions are stateless JWTs with no server-side record, so a password
// reset used to leave a stolen session working for the rest of the token's
// 30-day life — and a reset is precisely what someone does on noticing
// their account is compromised. resetPassword stamps sessionsValidFrom and
// this callback, which already re-reads the user on every session check,
// turns that into revocation.
describe("jwt callback session checks", () => {
  function dbUser(fields: Record<string, unknown> = {}) {
    return queryMock({
      _id: { toString: () => USER_ID },
      name: "Ana",
      email: "a@b.com",
      image: null,
      ...fields,
    });
  }

  async function check(token: Record<string, unknown>) {
    const config = await loadConfig();
    return config.callbacks.jwt({ token, user: undefined as never });
  }

  it("revokes a token whose sign-in predates sessionsValidFrom", async () => {
    const now = Date.now();
    vi.mocked(UserModel.findOne).mockReturnValue(
      dbUser({ sessionsValidFrom: new Date(now - 1_000) }) as never,
    );

    // Null is what makes Auth.js clear the session cookie.
    expect(await check({ sub: USER_ID, authAt: now - 2_000 })).toBeNull();
    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "session_ended",
      reason: "revoked",
      userId: USER_ID,
    });
  });

  it("keeps a token whose sign-in came after sessionsValidFrom", async () => {
    const now = Date.now();
    vi.mocked(UserModel.findOne).mockReturnValue(
      dbUser({ sessionsValidFrom: new Date(now - 2_000) }) as never,
    );

    expect(await check({ sub: USER_ID, authAt: now - 1_000 })).toMatchObject({
      sub: USER_ID,
      authAt: now - 1_000,
    });
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  // The signing-in-again case: the stamp is in the past by the time the
  // new sign-in happens, so the fresh authAt must survive its own check.
  // Getting this backwards would make the account permanently unusable.
  it("admits a fresh sign-in that happens after a revocation", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(
      dbUser({ sessionsValidFrom: new Date(Date.now() - 1_000) }) as never,
    );
    const config = await loadConfig();

    const token = await config.callbacks.jwt({
      token: {},
      user: { id: USER_ID, email: "a@b.com" } as never,
    });

    expect(token).toMatchObject({ sub: USER_ID });
  });

  it("keeps a session 89 days after its sign-in", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(dbUser() as never);
    expect(await check({ sub: USER_ID, authAt: Date.now() - 89 * DAY_MS })).toMatchObject({
      sub: USER_ID,
    });
  });

  it.each([
    ["91 days after its sign-in", { authAt: Date.now() - 91 * DAY_MS }],
    ["with no recorded sign-in time", {}],
  ])("ends a session %s, without asking the database", async (_, fields) => {
    expect(await check({ sub: USER_ID, ...fields })).toBeNull();
    expect(connectToDatabase).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "session_ended",
      reason: "expired",
      userId: USER_ID,
    });
  });

  it("ends the session of a user who no longer exists", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock(null) as never);

    expect(await check({ sub: USER_ID, authAt: Date.now() })).toBeNull();
    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "session_ended",
      reason: "user_missing",
      userId: USER_ID,
    });
  });

  it.each([[undefined], ["not-an-id"]])("ends a session with the user id %s", async (sub) => {
    expect(await check({ sub, authAt: Date.now() })).toBeNull();
    expect(UserModel.findOne).not.toHaveBeenCalled();
  });

  it("issues no session when the user is gone by the time of the sign-in", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(queryMock(null) as never);
    const config = await loadConfig();

    const token = await config.callbacks.jwt({
      token: { sub: "random-uuid" },
      user: { id: "random-uuid" } as never,
      account: { provider: "github", providerAccountId: "gh1" },
    });

    expect(token).toBeNull();
    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "session_ended",
      reason: "user_missing",
      userId: undefined,
    });
  });

  describe("when the database fails", () => {
    const outage = Object.assign(new Error("no server at 10.0.0.1"), { name: "OutageError" });

    it("keeps the token but marks it unavailable, then recovers", async () => {
      vi.mocked(connectToDatabase).mockRejectedValueOnce(outage);
      vi.mocked(isDatabaseUnreachable).mockReturnValue(true);
      vi.mocked(UserModel.findOne).mockReturnValue(dbUser() as never);
      const authAt = Date.now() - DAY_MS;

      const during = await check({ sub: USER_ID, authAt });
      expect(during).toEqual({ sub: USER_ID, authAt, unavailable: true });
      expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
        event: "session_check_unavailable",
        error: "OutageError",
        userId: USER_ID,
      });

      const after = await check(during as Record<string, unknown>);
      expect(after).toMatchObject({ sub: USER_ID, authAt });
      expect(after).not.toHaveProperty("unavailable");
    });

    it("does the same when the query fails on an open connection", async () => {
      vi.mocked(isDatabaseUnreachable).mockReturnValue(true);
      vi.mocked(UserModel.findOne).mockReturnValue({
        lean: vi.fn().mockRejectedValue(outage),
      } as never);

      expect(await check({ sub: USER_ID, authAt: Date.now() })).toMatchObject({
        unavailable: true,
      });
    });

    it("throws an error that is not an outage, so a bug never looks like one", async () => {
      vi.mocked(connectToDatabase).mockRejectedValue(new TypeError("bug"));
      vi.mocked(isDatabaseUnreachable).mockReturnValue(false);

      await expect(check({ sub: USER_ID, authAt: Date.now() })).rejects.toThrow("bug");
    });

    it("fails a sign-in instead of issuing an unchecked session", async () => {
      vi.mocked(connectToDatabase).mockRejectedValue(outage);
      vi.mocked(isDatabaseUnreachable).mockReturnValue(true);
      const config = await loadConfig();

      await expect(
        config.callbacks.jwt({ token: {}, user: { id: USER_ID } as never }),
      ).rejects.toBe(outage);
    });
  });
});

// Spec 0009 AC-3: the proxy runs a light config built from the same base.
// A cookie the full config mints must be read as the same user by the light
// one, and back, or the proxy would sign people out (or in) on its own.
describe("full and proxy config parity", () => {
  const SALT = "authjs.session-token";

  async function loadBoth() {
    const full = await loadConfig();
    // After loadConfig, so this is the module instance src/auth.ts used.
    const { proxyAuthConfig } = await import("@/auth.config");
    return { full: full as typeof full & { secret: string }, light: proxyAuthConfig };
  }

  it("shares the cookie secret, lifetime, pages and session callback", async () => {
    const { full, light } = await loadBoth();
    expect(light.secret).toBe(full.secret);
    expect(light.session).toBe(full.session);
    expect(light.pages).toBe((full as unknown as { pages: unknown }).pages);
    expect(light.callbacks.session).toBe(full.callbacks.session);
    expect(light.providers).toEqual([]);
  });

  it("reads a cookie the full config minted as the same user, and back", async () => {
    const { encode, decode } =
      await vi.importActual<typeof import("next-auth/jwt")>("next-auth/jwt");
    vi.mocked(UserModel.findOne).mockReturnValue(
      queryMock({
        _id: { toString: () => USER_ID },
        name: "Ana",
        email: "a@b.com",
        image: null,
      }) as never,
    );
    const { full, light } = await loadBoth();

    const signedIn = (await full.callbacks.jwt({
      token: {},
      user: { id: USER_ID, email: "a@b.com" } as never,
      account: { provider: "credentials" },
    })) as Record<string, unknown>;
    const cookie = await encode({
      token: signedIn,
      secret: full.secret,
      salt: SALT,
      maxAge: full.session.maxAge,
    });

    const read = await decode({ token: cookie, secret: light.secret, salt: SALT });
    const rolled = await light.callbacks.jwt({ token: read! } as never);
    const session = await light.callbacks.session({
      session: { user: {}, expires: "later" },
      token: rolled,
    } as never);
    expect(rolled).toMatchObject({ sub: USER_ID, email: "a@b.com", name: "Ana" });
    expect(session).toMatchObject({ user: { id: USER_ID } });

    // The proxy rolls the cookie; the full check must still accept it.
    const relayed = await encode({
      token: rolled as Record<string, unknown>,
      secret: light.secret,
      salt: SALT,
      maxAge: light.session.maxAge,
    });
    const reread = await decode({ token: relayed, secret: full.secret, salt: SALT });
    const checked = (await full.callbacks.jwt({ token: reread!, user: undefined as never })) as {
      sub: string;
    };
    expect(checked.sub).toBe(USER_ID);
  });
});

describe("session configuration", () => {
  it("states the JWT lifetime explicitly instead of inheriting the default", async () => {
    const config = await loadConfig();
    expect(config.session).toEqual({ strategy: "jwt", maxAge: 30 * 24 * 60 * 60 });
  });
});

describe("session callback", () => {
  it("copies token.sub onto session.user.id", async () => {
    const config = await loadConfig();
    const session = await config.callbacks.session({
      session: { user: { email: "a@b.com" } },
      token: { sub: "u1" },
    });
    expect((session as { user: { id: string } }).user.id).toBe("u1");
  });

  // The key has to be there: next-auth fills a missing one with the raw
  // token, which would look signed in.
  it("gives an unavailable session an explicit undefined user", async () => {
    const config = await loadConfig();
    const session = await config.callbacks.session({
      session: { user: { email: "a@b.com" }, expires: "later" },
      token: { sub: USER_ID, unavailable: true },
    });
    expect(session).toStrictEqual({ user: undefined, expires: "later" });
  });
});

// bcrypt at cost 12 takes on the order of a quarter-second, so a rejection
// that skipped it answered a question the caller was not entitled to ask:
// whether the address has a usable password account at all. That is the
// population credential stuffing and account pre-hijacking both target.
describe("password provider rejection timing", () => {
  it("still spends a bcrypt compare when no account exists", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    vi.mocked(verifyPassword).mockResolvedValue(false);

    const config = await loadConfig();
    const result = await config.providers[1].authorize?.({
      email: "nobody@b.com",
      password: "hunter2",
    });

    expect(result).toBeNull();
    expect(verifyPassword).toHaveBeenCalledTimes(1);
    // Against a throwaway hash, never the submitted password itself.
    const [password, hash] = vi.mocked(verifyPassword).mock.calls[0];
    expect(password).toBe("hunter2");
    expect(hash).toMatch(/^\$2[aby]\$/);
  });

  it("still spends a bcrypt compare for a passwordless account", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({
      _id: { toString: () => "u1" },
      passwordHash: null,
      emailVerifiedAt: new Date(),
    } as never);
    vi.mocked(verifyPassword).mockResolvedValue(false);

    const config = await loadConfig();
    await config.providers[1].authorize?.({ email: "a@b.com", password: "hunter2" });

    expect(verifyPassword).toHaveBeenCalledTimes(1);
  });

  it("still spends a bcrypt compare for an unverified account", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue({
      _id: { toString: () => "u1" },
      passwordHash: "hash",
      emailVerifiedAt: null,
    } as never);
    vi.mocked(verifyPassword).mockResolvedValue(false);

    const config = await loadConfig();
    await config.providers[1].authorize?.({ email: "a@b.com", password: "hunter2" });

    expect(verifyPassword).toHaveBeenCalledTimes(1);
    expect(vi.mocked(verifyPassword).mock.calls[0][1]).not.toBe("hash");
  });

  // The decoy must never be a way in: a caller who somehow knew it still
  // gets null, because the branch does not look at the comparison result.
  it("rejects even if the decoy comparison somehow succeeds", async () => {
    vi.mocked(UserModel.findOne).mockResolvedValue(null as never);
    vi.mocked(verifyPassword).mockResolvedValue(true);

    const config = await loadConfig();
    const result = await config.providers[1].authorize?.({
      email: "nobody@b.com",
      password: "whatever",
    });

    expect(result).toBeNull();
  });

  // Over-limit callers are refused before the database is touched, so
  // there is nothing to equalise there and no bcrypt to spend.
  it("does not spend one when the rate limit already refused the attempt", async () => {
    vi.mocked(consumeRateLimitForIp).mockResolvedValue({
      allowed: false,
      limit: 100,
      remaining: 0,
      retryAfterSeconds: 900,
    });

    const config = await loadConfig();
    await expect(
      config.providers[1].authorize?.({ email: "a@b.com", password: "hunter2" }),
    ).rejects.toMatchObject({ code: "rate_limited" });

    expect(verifyPassword).not.toHaveBeenCalled();
  });
});
