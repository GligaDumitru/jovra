import { beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  APP_URL: "https://jovra.example.com",
  VERCEL_ENV: undefined as "production" | "preview" | "development" | undefined,
  VERCEL_URL: undefined as string | undefined,
}));

vi.mock("@/lib/env", () => ({ env }));

import { appUrl } from "@/lib/app-url";

const PREVIEW_HOST = "jovra-git-feature-abc123.vercel.app";

beforeEach(() => {
  env.VERCEL_ENV = undefined;
  env.VERCEL_URL = undefined;
});

describe("appUrl (spec 0008, AC-4)", () => {
  it("names the preview deployment on a preview", () => {
    env.VERCEL_ENV = "preview";
    env.VERCEL_URL = PREVIEW_HOST;
    expect(appUrl()).toBe(`https://${PREVIEW_HOST}`);
  });

  it("keeps APP_URL in production, even with VERCEL_URL set", () => {
    env.VERCEL_ENV = "production";
    env.VERCEL_URL = "jovra-prod-xyz.vercel.app";
    expect(appUrl()).toBe("https://jovra.example.com");
  });

  it("keeps APP_URL on a preview without VERCEL_URL", () => {
    env.VERCEL_ENV = "preview";
    expect(appUrl()).toBe("https://jovra.example.com");
  });

  it("keeps APP_URL off Vercel (local, CI, e2e)", () => {
    expect(appUrl()).toBe("https://jovra.example.com");
  });

  it("keeps APP_URL in a Vercel development environment", () => {
    env.VERCEL_ENV = "development";
    env.VERCEL_URL = PREVIEW_HOST;
    expect(appUrl()).toBe("https://jovra.example.com");
  });
});
