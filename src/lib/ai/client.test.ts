import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ env: { AI_GATEWAY_API_KEY: undefined } }));

import { isAiConfigured } from "@/lib/ai/client";
import { env } from "@/lib/env";

afterEach(() => {
  delete process.env.VERCEL_OIDC_TOKEN;
  (env as { AI_GATEWAY_API_KEY?: string }).AI_GATEWAY_API_KEY = undefined;
});

describe("isAiConfigured", () => {
  it("is false when neither an API key nor an OIDC token is present", () => {
    expect(isAiConfigured()).toBe(false);
  });

  it("is true when AI_GATEWAY_API_KEY is set", () => {
    (env as { AI_GATEWAY_API_KEY?: string }).AI_GATEWAY_API_KEY = "key";
    expect(isAiConfigured()).toBe(true);
  });

  it("is true when VERCEL_OIDC_TOKEN is set (deployed/linked Vercel project)", () => {
    process.env.VERCEL_OIDC_TOKEN = "token";
    expect(isAiConfigured()).toBe(true);
  });
});
