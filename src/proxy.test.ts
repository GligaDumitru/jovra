import { describe, expect, it, vi } from "vitest";

// Spec 0009 AC-3: the proxy makes no Mongo call. Each mock below records
// whether its module was ever loaded; the proxy must load none of them.
const loaded = vi.hoisted(() => new Set<string>());
const builtWith = vi.hoisted(() => [] as unknown[]);
vi.mock("mongoose", () => {
  loaded.add("mongoose");
  return { default: {} };
});
vi.mock("@/lib/db", () => {
  loaded.add("@/lib/db");
  return {};
});
vi.mock("@/models/User", () => {
  loaded.add("@/models/User");
  return {};
});
vi.mock("@/auth", () => {
  loaded.add("@/auth");
  return {};
});

// The real next-auth needs a running Next.js; this one hands back the
// handler and keeps the config it was built from.
vi.mock("next-auth", () => ({
  default: (config: unknown) => {
    builtWith.push(config);
    return { auth: (handler: unknown) => handler };
  },
}));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { AUTH_SECRET: "test-secret" } }));

import type { NextRequest } from "next/server";

import { proxyAuthConfig } from "@/auth.config";
import { ANON_DRAFT_COOKIE } from "@/lib/resume/anon-cookie";
import proxy from "@/proxy";

type Handler = (req: unknown) => Response | undefined;

function request(path: string, { user, anonCookie }: { user?: object; anonCookie?: string } = {}) {
  return {
    nextUrl: new URL(path, "http://localhost:3000") as NextRequest["nextUrl"],
    auth: user ? { user } : null,
    cookies: {
      get: (name: string) =>
        name === ANON_DRAFT_COOKIE && anonCookie ? { value: anonCookie } : undefined,
    },
  };
}

describe("proxy", () => {
  it("loads nothing that reaches the database", () => {
    expect([...loaded]).toEqual([]);
  });

  it("is built from the light config", () => {
    expect(builtWith).toEqual([proxyAuthConfig]);
    expect(builtWith[0]).toBe(proxyAuthConfig);
  });

  it("sends a signed out visitor from /dashboard and /account to sign in", () => {
    for (const path of ["/dashboard", "/account/settings"]) {
      const response = (proxy as unknown as Handler)(request(path));
      expect(response?.status).toBe(307);
      const location = new URL(response!.headers.get("location")!);
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("callbackUrl")).toBe(path);
    }
  });

  it("lets a signed in visitor through", () => {
    expect(
      (proxy as unknown as Handler)(request("/dashboard", { user: { id: "u" } })),
    ).toBeUndefined();
  });

  it("gives a signed out builder visitor an anon draft cookie once", () => {
    const response = (proxy as unknown as Handler)(request("/builder"));
    expect(response?.headers.get("set-cookie")).toContain(`${ANON_DRAFT_COOKIE}=`);
    expect((proxy as unknown as Handler)(request("/builder", { anonCookie: "x" }))).toBeUndefined();
    expect(
      (proxy as unknown as Handler)(request("/builder", { user: { id: "u" } })),
    ).toBeUndefined();
  });
});
