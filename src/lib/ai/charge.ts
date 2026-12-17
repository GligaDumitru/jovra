import "server-only";

import { type AiFeature, logSecurityEvent } from "@/lib/auth/security-log";
import {
  callerIp,
  consumeRateLimit,
  type RateLimitBucket,
  refundRateLimit,
} from "@/lib/rate-limit";

export interface AiBuckets {
  account: RateLimitBucket;
  address: RateLimitBucket;
}

// The builder tools' budgets: 20 per hour per account, 60 per hour per
// address. The signed in import passes the `upload` pair instead (AC-16).
const BUILDER_BUCKETS: AiBuckets = { account: "ai", address: "ai-ip" };

// Charges one AI call against the account, then the address (spec 0007,
// AC-2). Runs after every check that costs nothing, right before the model
// call, and only for a signed in caller. The caller passes the id of the
// user `requireUser()` returned; the session is never read again here, so
// a session that ends between the check and the charge cannot move the
// charge onto an `ip:` key.
//
// The account goes first: a refused account never spends the address
// budget its neighbours share. A refused address gives the account unit
// back, at the same charge time so the refund finds the right window.
export async function chargeAi(
  feature: AiFeature,
  userId: string,
  buckets: AiBuckets = BUILDER_BUCKETS,
): Promise<{ ok: boolean }> {
  const chargedAt = Date.now();
  const accountKey = `user:${userId}`;

  const account = await consumeRateLimit(buckets.account, accountKey, chargedAt);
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

  const address = await consumeRateLimit(buckets.address, `ip:${ip}`, chargedAt);
  if (!address.allowed) {
    await refundRateLimit(buckets.account, accountKey, chargedAt);
    logSecurityEvent({ event: "ai_refused", reason: "rate_limited", feature, scope: "ip" });
    return { ok: false };
  }

  return { ok: true };
}
