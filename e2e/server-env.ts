import { E2E_BASE_URL, E2E_MONGODB_URI, E2E_PORT } from "./env";

// The environment every production build and server under test runs with.
// Shared by playwright.config.ts and scripts/baseline, so the numbers and
// the specs always describe the same app.
export const serverEnv: Record<string, string> = {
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
};
