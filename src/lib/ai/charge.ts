import "server-only";

import { type AiFeature, logSecurityEvent } from "@/lib/auth/security-log";
import { callerIp, callerKey, consumeRateLimit, refundRateLimit } from "@/lib/rate-limit";

// Charges one builder AI call against the account, then the address
// (spec 0007, AC-2). Runs after every check that costs nothing, right
// before the model call, and only for a signed in caller, so the account
// key is always `user:<id>`.
//
// The account goes first: a refused account never spends the address
// budget its neighbours share. A refused address gives the account unit
// back, at the same charge time so the refund finds the right window.
export async function chargeAi(feature: AiFeature): Promise<{ ok: boolean }> {
  const chargedAt = Date.now();
  const accountKey = await callerKey();

  const account = await consumeRateLimit("ai", accountKey, chargedAt);
  if (!account.allowed) {
    logSecurityEvent({ event: "ai_refused", reason: "rate_limited", feature, scope: "account" });
    return { ok: false };
  }

  // No forwarding header (a local run with no proxy): every such caller
  // would share one bucket, so only the account budget applies. On Vercel
  // the header is always set.
  const ip = await callerIp();
  if (ip === "unknown") {
    return { ok: true };
  }

  const address = await consumeRateLimit("ai-ip", `ip:${ip}`, chargedAt);
  if (!address.allowed) {
    await refundRateLimit("ai", accountKey, chargedAt);
    logSecurityEvent({ event: "ai_refused", reason: "rate_limited", feature, scope: "ip" });
    return { ok: false };
  }

  return { ok: true };
}
