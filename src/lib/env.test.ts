import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const REQUIRED = {
  MONGODB_URI: "mongodb://localhost/test",
  AUTH_SECRET: "secret",
  AUTH_GITHUB_ID: "id",
  AUTH_GITHUB_SECRET: "secret",
  RESEND_API_KEY: "key",
  EMAIL_FROM: "noreply@jovra.test",
  APP_URL: "https://jovra.test",
};

const ENV_KEYS = [...Object.keys(REQUIRED), "NODE_ENV", "AI_GATEWAY_API_KEY"];
const originalValues: Record<string, string | undefined> = {};

beforeEach(() => {
  vi.resetModules();
  for (const key of ENV_KEYS) {
    originalValues[key] = process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (originalValues[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = originalValues[key];
    }
  }
});

describe("env", () => {
  it("parses successfully when every required variable is present", async () => {
    Object.assign(process.env, REQUIRED);
    delete process.env.AI_GATEWAY_API_KEY;
    const { env } = await import("@/lib/env");
    expect(env.MONGODB_URI).toBe(REQUIRED.MONGODB_URI);
    expect(env.AI_GATEWAY_API_KEY).toBeUndefined();
  });

  it("throws listing every missing variable", async () => {
    for (const key of ENV_KEYS) {
      delete process.env[key];
    }
    await expect(import("@/lib/env")).rejects.toThrow(/MONGODB_URI/);
  });
});
