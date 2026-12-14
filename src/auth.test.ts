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
vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/rate-limit", () => ({
  consumeAccountAttempt: vi.fn(),
  consumeRateLimitForIp: vi.fn(),
  refundAccountAttempt: vi.fn(),
  refundRateLimitForIp: vi.fn(),
}));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));
vi.mock("@/models/User", () => ({
  UserModel: { findOne: vi.fn() },
}));

import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";

import { fetchGithubProfile, resolveGithubSignIn } from "@/lib/auth/github";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { logSecurityEvent } from "@/lib/auth/security-log";
import { consumeOnboardingClaimToken, verifyLoginLinkToken } from "@/lib/auth/service";
import {
  consumeAccountAttempt,
  consumeRateLimitForIp,
  refundAccountAttempt,
  refundRateLimitForIp,
} from "@/lib/rate-limit";
import { UserModel } from "@/models/User";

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
    expect(result).toEqual({ id: "u1", email: "a@b.com", name: "Ana" });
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

    expect(result).toEqual({ id: "u1", email: "a@b.com", name: "Ana" });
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
    vi.mocked(verifyLoginLinkToken).mockResolvedValue({ error: "Invalid or expired link." });
    vi.mocked(consumeOnboardingClaimToken).mockResolvedValue({
      error: "Invalid or expired onboarding claim.",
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
    await config.callbacks.jwt({ token: { sub: "u1" }, user: undefined as never });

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
    vi.mocked(verifyLoginLinkToken).mockResolvedValue({ error: "Invalid or expired link." });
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
    expect(resolveGithubSignIn).toHaveBeenCalledExactlyOnceWith({
      githubId: "gh1",
      email: null,
      name: "Ana",
      image: null,
      emailLookupFailed: failed,
    });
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
        _id: { toString: () => "existing" },
        name: "Renamed Later",
        email: "a@b.com",
        image: null,
      }) as never,
    );
    const config = await loadConfig();
    const token = await config.callbacks.jwt({
      token: { sub: "existing", name: "Stale Name", email: "a@b.com" },
      user: undefined as never,
    });
    expect(UserModel.findOne).toHaveBeenCalledWith({ _id: "existing" });
    expect(token).toEqual({
      sub: "existing",
      name: "Renamed Later",
      email: "a@b.com",
      picture: null,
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

  it("leaves the token untouched when there's no sub and no user to look up", async () => {
    const config = await loadConfig();
    const token = await config.callbacks.jwt({
      token: {},
      user: undefined as never,
    });
    expect(token).toEqual({});
  });
});

// Sessions are stateless JWTs with no server-side record, so a password
// reset used to leave a stolen session working for the rest of the token's
// 30-day life — and a reset is precisely what someone does on noticing
// their account is compromised. resetPassword stamps sessionsValidFrom and
// this callback, which already re-reads the user on every session check,
// turns that into revocation.
describe("jwt callback session revocation", () => {
  function dbUser(fields: Record<string, unknown>) {
    return queryMock({
      _id: { toString: () => "u1" },
      name: "Ana",
      email: "a@b.com",
      image: null,
      ...fields,
    });
  }

  it("revokes a token whose sign-in predates sessionsValidFrom", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(
      dbUser({ sessionsValidFrom: new Date(2_000) }) as never,
    );
    const config = await loadConfig();

    const token = await config.callbacks.jwt({
      token: { sub: "u1", authAt: 1_000 },
      user: undefined as never,
    });

    // Null is what makes Auth.js clear the session cookie.
    expect(token).toBeNull();
  });

  it("keeps a token whose sign-in came after sessionsValidFrom", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(
      dbUser({ sessionsValidFrom: new Date(2_000) }) as never,
    );
    const config = await loadConfig();

    const token = await config.callbacks.jwt({
      token: { sub: "u1", authAt: 3_000 },
      user: undefined as never,
    });

    expect(token).toMatchObject({ sub: "u1", authAt: 3_000 });
  });

  // Tokens minted before sessionsValidFrom existed carry no authAt. They
  // are by definition older than any revocation, so they have to go.
  it("revokes a token with no authAt once the account has a revocation stamp", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(
      dbUser({ sessionsValidFrom: new Date(2_000) }) as never,
    );
    const config = await loadConfig();

    const token = await config.callbacks.jwt({
      token: { sub: "u1" },
      user: undefined as never,
    });

    expect(token).toBeNull();
  });

  it("leaves sessions alone on an account that has never revoked", async () => {
    vi.mocked(UserModel.findOne).mockReturnValue(dbUser({ sessionsValidFrom: null }) as never);
    const config = await loadConfig();

    const token = await config.callbacks.jwt({
      token: { sub: "u1" },
      user: undefined as never,
    });

    expect(token).toMatchObject({ sub: "u1" });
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
      user: { id: "u1", email: "a@b.com" } as never,
    });

    expect(token).toMatchObject({ sub: "u1" });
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
