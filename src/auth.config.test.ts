import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { AUTH_SECRET: "test-secret" } }));

import { isPastSignInCap, proxyAuthConfig, SIGN_IN_MAX_AGE_MS } from "@/auth.config";
import { logSecurityEvent } from "@/lib/auth/security-log";

const DAY_MS = 24 * 60 * 60 * 1000;
const USER_ID = "65f000000000000000000001";

function lightJwt(token: Record<string, unknown>) {
  return proxyAuthConfig.callbacks.jwt({ token } as never);
}

beforeEach(() => {
  vi.resetAllMocks();
});

// Spec 0009 AC-3: the proxy's jwt callback, which makes no database call.
describe("proxy jwt callback", () => {
  it("returns the token unchanged inside the 90 day cap", async () => {
    const token = { sub: USER_ID, name: "Ana", authAt: Date.now() - 89 * DAY_MS };
    expect(await lightJwt({ ...token })).toEqual(token);
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  it("drops a mark an earlier outage left in the token", async () => {
    const token = { sub: USER_ID, authAt: Date.now(), unavailable: true };
    expect(await lightJwt(token)).toEqual({ sub: USER_ID, authAt: token.authAt });
  });

  it("ends a token past the 90 day cap, so Auth.js clears the cookie", async () => {
    expect(await lightJwt({ sub: USER_ID, authAt: Date.now() - 91 * DAY_MS })).toBeNull();
    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "session_ended",
      reason: "expired",
      userId: USER_ID,
    });
  });

  it("ends a token with no sign in time", async () => {
    expect(await lightJwt({ sub: USER_ID })).toBeNull();
  });
});

describe("isPastSignInCap", () => {
  it("draws the line at 90 days", () => {
    const now = Date.now();
    vi.useFakeTimers({ now });
    try {
      expect(isPastSignInCap({ authAt: now - SIGN_IN_MAX_AGE_MS })).toBe(false);
      expect(isPastSignInCap({ authAt: now - SIGN_IN_MAX_AGE_MS - 1 })).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("session callback", () => {
  it("gives an unavailable session an explicit undefined user", async () => {
    const session = await proxyAuthConfig.callbacks.session({
      session: { user: { email: "a@b.com" }, expires: "later" },
      token: { sub: USER_ID, unavailable: true },
    } as never);
    expect(session).toStrictEqual({ user: undefined, expires: "later" });
  });

  // covers: spec 0009 AC-3: the light config reads the same user the token names
  it("puts the token's user id on the session", async () => {
    const session = await proxyAuthConfig.callbacks.session({
      session: { user: { email: "a@b.com" }, expires: "later" },
      token: { sub: USER_ID },
    } as never);
    expect(session).toStrictEqual({
      user: { email: "a@b.com", id: USER_ID },
      expires: "later",
    });
  });

  it("leaves a session alone when the token names no user", async () => {
    const session = await proxyAuthConfig.callbacks.session({
      session: { user: { email: "a@b.com" }, expires: "later" },
      token: {},
    } as never);
    expect(session).toStrictEqual({ user: { email: "a@b.com" }, expires: "later" });
  });
});
