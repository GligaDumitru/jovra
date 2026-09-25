import "server-only";

import { env } from "@/lib/env";

// Routed through the Vercel AI Gateway by default when a plain
// "provider/model" string is passed as `model`. Gemini Flash for the
// $0-budget default — the Gateway's free tier serves it with no
// AI_GATEWAY_API_KEY needed when running on/linked to Vercel; newer
// Gemini 3.x models are gated behind paid credits.
export const AI_MODEL = "google/gemini-2.5-flash";

// Vercel's AI Gateway authenticates via OIDC automatically in production
// and locally after `vercel env pull` — VERCEL_OIDC_TOKEN is present
// with zero manual setup. AI_GATEWAY_API_KEY is only a fallback for
// environments without either.
export function isAiConfigured() {
  return !!env.AI_GATEWAY_API_KEY || !!process.env.VERCEL_OIDC_TOKEN;
}
