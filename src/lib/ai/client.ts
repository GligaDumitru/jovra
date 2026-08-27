import "server-only";

import { env } from "@/lib/env";

// Routed through the Vercel AI Gateway by default when a plain "provider/model"
// string is passed as `model` (no explicit gateway() call needed) — reads
// AI_GATEWAY_API_KEY automatically. Gemini Flash per the backlog's $0-budget
// default provider choice (Anthropic has no ongoing free tier).
export const AI_MODEL = "google/gemini-2.0-flash";

export function isAiConfigured() {
  return !!env.AI_GATEWAY_API_KEY;
}
