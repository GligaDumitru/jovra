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

const ENV_KEYS = [
  ...Object.keys(REQUIRED),
  "NODE_ENV",
  "AI_GATEWAY_API_KEY",
  "EMAIL_TRANSPORT",
  "BLOB_PUBLIC_HOSTNAME",
];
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

  it("defaults EMAIL_TRANSPORT to resend", async () => {
    Object.assign(process.env, REQUIRED);
    delete process.env.EMAIL_TRANSPORT;
    const { env } = await import("@/lib/env");
    expect(env.EMAIL_TRANSPORT).toBe("resend");
  });

  it("allows the noop transport when APP_URL is local", async () => {
    Object.assign(process.env, REQUIRED, {
      APP_URL: "http://localhost:3100",
      EMAIL_TRANSPORT: "noop",
    });
    const { env } = await import("@/lib/env");
    expect(env.EMAIL_TRANSPORT).toBe("noop");
  });

  // The whole point of the guard: a deployment that sets this by accident
  // must fail at boot rather than quietly drop every verification and
  // password-reset mail.
  it("refuses the noop transport when APP_URL is a real deployment", async () => {
    Object.assign(process.env, REQUIRED, {
      APP_URL: "https://jovra.gligadumitru.com",
      EMAIL_TRANSPORT: "noop",
    });
    await expect(import("@/lib/env")).rejects.toThrow(
      /only allowed when APP_URL points at localhost/,
    );
  });
});

// Optional, and only the PDF renderer reads it — but a malformed value
// would silently stop matching this deployment's own blob host and blank
// out every avatar in an export, so it fails at boot instead.
describe("BLOB_PUBLIC_HOSTNAME", () => {
  beforeEach(() => {
    Object.assign(process.env, REQUIRED);
  });

  it("is undefined when unset, which leaves the renderer's generic check in place", async () => {
    delete process.env.BLOB_PUBLIC_HOSTNAME;
    const { env } = await import("@/lib/env");
    expect(env.BLOB_PUBLIC_HOSTNAME).toBeUndefined();
  });

  it("accepts a bare Vercel Blob public hostname", async () => {
    process.env.BLOB_PUBLIC_HOSTNAME = "store123.public.blob.vercel-storage.com";
    const { env } = await import("@/lib/env");
    expect(env.BLOB_PUBLIC_HOSTNAME).toBe("store123.public.blob.vercel-storage.com");
  });

  it("refuses a value carrying a scheme, a path or the wrong domain", async () => {
    for (const value of [
      "https://store.public.blob.vercel-storage.com",
      "store.public.blob.vercel-storage.com/resume-photos",
      "store.blob.vercel-storage.com",
      "evil.test",
    ]) {
      vi.resetModules();
      process.env.BLOB_PUBLIC_HOSTNAME = value;
      await expect(import("@/lib/env")).rejects.toThrow("BLOB_PUBLIC_HOSTNAME");
    }
  });
});
