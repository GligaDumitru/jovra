import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { AI_GATEWAY_API_KEY: undefined } }));
// The real helper, spied on: it decides where a token is looked for, which is
// the thing under test. The "no token" case overrides it, because the real one
// would try to fetch a token with the developer's own Vercel login.
vi.mock("@vercel/oidc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@vercel/oidc")>();
  return { ...actual, getVercelOidcToken: vi.fn(actual.getVercelOidcToken) };
});

import { getVercelOidcToken } from "@vercel/oidc";

import { isAiConfigured } from "@/lib/ai/client";
import { env } from "@/lib/env";

// Where Vercel's runtime puts each request's headers, OIDC token included.
const REQUEST_CONTEXT = Symbol.for("@vercel/request-context");
const globals = globalThis as Record<symbol, unknown>;

// Shaped like a real token: the helper reads the expiry out of it.
function unexpiredToken() {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "none" })}.${part({ exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
}

beforeEach(() => {
  vi.stubEnv("VERCEL_OIDC_TOKEN", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  delete globals[REQUEST_CONTEXT];
  (env as { AI_GATEWAY_API_KEY?: string }).AI_GATEWAY_API_KEY = undefined;
});

describe("isAiConfigured", () => {
  it("is false when neither an API key nor an OIDC token is present", async () => {
    vi.mocked(getVercelOidcToken).mockRejectedValueOnce(new Error("no token"));
    expect(await isAiConfigured()).toBe(false);
  });

  it("is true when AI_GATEWAY_API_KEY is set", async () => {
    (env as { AI_GATEWAY_API_KEY?: string }).AI_GATEWAY_API_KEY = "key";
    expect(await isAiConfigured()).toBe(true);
  });

  // A deployed function gets the token per request, never as an environment
  // variable. Checking only the variable turned AI off on the live site.
  it("is true on a deployment, where the token arrives with the request", async () => {
    const headers = { "x-vercel-oidc-token": unexpiredToken() };
    globals[REQUEST_CONTEXT] = { get: () => ({ headers }) };
    expect(await isAiConfigured()).toBe(true);
  });

  it("is true when VERCEL_OIDC_TOKEN is set (local, after `vercel env pull`)", async () => {
    vi.stubEnv("VERCEL_OIDC_TOKEN", unexpiredToken());
    expect(await isAiConfigured()).toBe(true);
  });
});
