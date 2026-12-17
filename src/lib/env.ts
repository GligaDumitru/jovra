import "server-only";
import { z } from "zod";

const envSchema = z.object({
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  AUTH_SECRET: z.string().min(1, "AUTH_SECRET is required"),
  AUTH_GITHUB_ID: z.string().min(1, "AUTH_GITHUB_ID is required"),
  AUTH_GITHUB_SECRET: z.string().min(1, "AUTH_GITHUB_SECRET is required"),
  RESEND_API_KEY: z.string().min(1, "RESEND_API_KEY is required"),
  EMAIL_FROM: z.string().min(1, "EMAIL_FROM is required"),
  APP_URL: z.string().min(1, "APP_URL is required"),
  // "noop" drops outgoing mail instead of handing it to Resend. The e2e
  // suite needs it: rate-limit.spec.ts submits the forgot password
  // form 20 times in a row on purpose, and auth/passwordless specs each
  // trigger sends of their own, so a full run spent ~25 messages of real
  // quota — against @jovra.test addresses that can only bounce, which
  // costs sending reputation on top of the quota. See the guard below:
  // this is refused outside localhost so it can never silently disable
  // mail in a real deployment.
  EMAIL_TRANSPORT: z.enum(["resend", "noop"]).default("resend"),
  // Optional, not fail-closed — AI features are supplementary, so a
  // missing key degrades them gracefully instead of blocking every route.
  AI_GATEWAY_API_KEY: z.string().min(1).optional(),
  // This deployment's own blob host, e.g.
  // "abc123.public.blob.vercel-storage.com". Only the PDF renderer reads
  // it, to pin the one cross-origin host it permits to this store instead
  // of any tenant's (lib/pdf/allowed-render-request.ts). Optional because
  // a wrong value would blank out avatars in every export: unset, the
  // renderer keeps matching the generic Vercel Blob hostname shape.
  // Set by the platform, not by us. VERCEL picks the serverless Chromium
  // build for PDF export; CI adds the Linux sandbox flags it needs there.
  VERCEL: z.string().optional(),
  CI: z.string().optional(),
  // Also set by the platform. On a preview, appUrl() (lib/app-url.ts)
  // builds links from VERCEL_URL instead of APP_URL, which names the
  // production domain (spec 0008, AC-4). VERCEL_URL is a bare host, so a
  // malformed value fails here at boot instead of in `new URL()` later.
  VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),
  VERCEL_URL: z
    .string()
    .regex(/^[a-z0-9.-]+$/, "VERCEL_URL must be a bare hostname, with no scheme or path")
    .optional(),
  // Appears once Protection Bypass for Automation is on in the Vercel
  // project. Headless Chromium sends it to the app's own origin on a
  // preview, so the print page loads past SSO protection (spec 0008, AC-5).
  // Never logged.
  VERCEL_AUTOMATION_BYPASS_SECRET: z.string().min(1).optional(),
  BLOB_PUBLIC_HOSTNAME: z
    .string()
    .regex(
      /^[a-z0-9][a-z0-9-]*\.public\.blob\.vercel-storage\.com$/,
      "BLOB_PUBLIC_HOSTNAME must be a bare Vercel Blob public hostname, with no scheme or path",
    )
    .optional(),
});

function isLocalUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

function loadEnv() {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const missing = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(
      `Invalid or missing environment variables: ${missing}. Check .env.local against .env.example.`,
    );
  }

  // Fail at boot, not at the first send that quietly goes nowhere. A
  // deployment that sets EMAIL_TRANSPORT=noop by accident would otherwise
  // look healthy while every verification and password-reset mail
  // vanished.
  if (parsed.data.EMAIL_TRANSPORT === "noop" && !isLocalUrl(parsed.data.APP_URL)) {
    throw new Error(
      `EMAIL_TRANSPORT=noop is only allowed when APP_URL points at localhost (got ${parsed.data.APP_URL}). ` +
        "It exists for the e2e suite; unset it to send mail through Resend.",
    );
  }

  return parsed.data;
}

export const env = loadEnv();
