import { defineConfig, devices } from "@playwright/test";

import { E2E_BASE_URL, E2E_MONGODB_URI, E2E_PORT } from "./e2e/env";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? "list" : "html",
  use: {
    baseURL: E2E_BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    // Regular specs run on desktop only; `*.mobile.spec.ts` files run only
    // on the "mobile" project below (see the mirrored testMatch there) —
    // keeps the mobile-native redesign's own coverage from doubling every
    // existing desktop spec's CI time for surfaces that never change
    // between the two.
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: /.*\.mobile\.spec\.ts/ },
    {
      // Pixel 7, not an iPhone preset — deliberately stays on the
      // `chromium` engine (its `defaultBrowserType`) so this project
      // doesn't need CI to install and maintain a second browser engine
      // (webkit) just for one viewport-size concern; the mobile-native
      // redesign is a CSS/layout/JS concern, not a rendering-engine one.
      name: "mobile",
      use: { ...devices["Pixel 7"] },
      testMatch: /.*\.mobile\.spec\.ts/,
    },
  ],
  // Tests run against a production build, not `next dev` — matching Next's
  // own recommendation, and doubly important here: two of this session's
  // three real production incidents (a jsdom/Turbopack bundling crash, plus
  // this project's earlier PDF-export chromium binary issue) were only ever
  // reproducible under an actual production build, never in dev.
  webServer: {
    // Runs next start through a small wrapper that filters a short,
    // explicit allowlist of known-expected error blocks out of what
    // reaches the terminal (see run-filtered-server.mjs) — specs that
    // trigger real errors on purpose (a placeholder email key, deliberately
    // wrong login credentials) shouldn't make every other run's output
    // suspect. Playwright's own webServer.stdout/stderr only supports
    // "pipe"/"ignore", not selective filtering, hence the wrapper.
    command: `pnpm build && node e2e/run-filtered-server.mjs`,
    url: E2E_BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      E2E_PORT: String(E2E_PORT),
      MONGODB_URI: E2E_MONGODB_URI,
      // next start (production mode) validates the request Host header
      // against a trusted list; localhost:3100 isn't the app's normal
      // origin, so Auth.js needs this to stop rejecting every request.
      AUTH_TRUST_HOST: "true",
      AUTH_SECRET: process.env.AUTH_SECRET ?? "e2e-test-secret-do-not-use-in-prod",
      AUTH_GITHUB_ID: process.env.AUTH_GITHUB_ID ?? "e2e-placeholder-id",
      AUTH_GITHUB_SECRET: process.env.AUTH_GITHUB_SECRET ?? "e2e-placeholder-secret",
      // Never the real key, even when .env.local has one: e2e/env.ts loads
      // that file into process.env before this runs, so forwarding it sent
      // every suite run's mail through the production Resend account —
      // roughly 25 messages a run, to @jovra.test addresses that only
      // bounce. EMAIL_TRANSPORT=noop below is what actually stops the
      // sends; the placeholder key means there is nothing to send with
      // even if that branch were ever missed. No test reads a real inbox:
      // global-setup.ts seeds E2E_MAGIC_LINK_TOKEN directly.
      RESEND_API_KEY: "e2e-placeholder-key",
      EMAIL_TRANSPORT: "noop",
      EMAIL_FROM: process.env.EMAIL_FROM ?? "Jovra <e2e@resend.dev>",
      APP_URL: E2E_BASE_URL,
    },
  },
});
