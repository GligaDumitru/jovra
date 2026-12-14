import { getVercelOidcToken } from "@vercel/oidc";
import "server-only";

import { env } from "@/lib/env";

// Routed through the Vercel AI Gateway by default when a plain
// "provider/model" string is passed as `model`. Gemini Flash for the
// $0-budget default — the Gateway's free tier serves it with no
// AI_GATEWAY_API_KEY needed when running on/linked to Vercel; newer
// Gemini 3.x models are gated behind paid credits.
export const AI_MODEL = "google/gemini-2.5-flash";

// Vercel's AI Gateway authenticates via OIDC with zero manual setup, but the
// token lives in two places: a deployed function receives it as a header on
// each request, while VERCEL_OIDC_TOKEN exists only in builds and locally
// after `vercel env pull`. The helper checks both, and is the same one the
// Gateway provider calls, so this answer matches what a real call will find.
// AI_GATEWAY_API_KEY is only a fallback for environments without either.
//
// Call it while handling a request: there is no token outside one.
export async function isAiConfigured() {
  return !!env.AI_GATEWAY_API_KEY || (await hasVercelOidcToken());
}

async function hasVercelOidcToken() {
  try {
    return !!(await getVercelOidcToken());
  } catch {
    // Throws when there is no usable token in either place.
    return false;
  }
}
