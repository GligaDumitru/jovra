import "server-only";

import { env } from "@/lib/env";

// Routed through the Vercel AI Gateway by default when a plain "provider/model"
// string is passed as `model` (no explicit gateway() call needed). Gemini
// Flash per the backlog's $0-budget default provider choice (Anthropic has
// no ongoing free tier). Confirmed via a real generation call that the
// gateway's free tier (no payment, no AI_GATEWAY_API_KEY needed at all when
// running on/linked to Vercel — see isAiConfigured below) serves this exact
// model; newer Gemini 3.x models are gated behind paid credits.
export const AI_MODEL = "google/gemini-2.5-flash";

// Vercel's AI Gateway authenticates via OIDC automatically — in production
// (real Vercel deployment) and locally after `vercel link` + `vercel env
// pull` (which is what's already happened for this project), a
// VERCEL_OIDC_TOKEN is present with zero manual setup. AI_GATEWAY_API_KEY is
// only needed as a fallback for environments without either (CI, a fresh
// clone that's never been linked). Confirmed both auth paths work via a real
// generation call, not just by reading the docs.
export function isAiConfigured() {
  return !!env.AI_GATEWAY_API_KEY || !!process.env.VERCEL_OIDC_TOKEN;
}
