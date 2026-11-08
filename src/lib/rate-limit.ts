import { headers } from "next/headers";
import "server-only";

import { getSession } from "@/lib/auth/dal";
import { connectToDatabase } from "@/lib/db";
import { RateLimitModel } from "@/models/RateLimit";

// Nothing in this app was metered. Registration, password reset, magic
// links, account creation through onboarding, file upload, AI extraction,
// AI summarization and PDF export were all unbounded, which made them a
// way to spend someone else's money (AI tokens, Chromium time), to create
// unlimited accounts, and to drive mail to arbitrary third-party
// addresses from a domain whose reputation is not the sender's.
//
// Fixed window rather than a sliding log: a window boundary lets a caller
// burst up to 2x the limit across two adjacent windows, which is an
// acceptable trade for a single atomic increment per request and no
// per-request cleanup. The limits here are abuse ceilings, not quotas —
// they sit far above what the UI generates.

export type RateLimitBucket =
  "ai" | "auth-attempt" | "email-send" | "email-source" | "export" | "signup" | "upload";

type BucketPolicy = { limit: number; windowMs: number };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// Deliberately per-bucket rather than one global number: an export is
// seconds of CPU, a magic-link request is an email someone else receives,
// and a failed sign-in is neither.
const POLICIES: Record<RateLimitBucket, BucketPolicy> = {
  // Each call is a model invocation billed to this account.
  ai: { limit: 20, windowMs: HOUR },
  // Credential stuffing, not cost. Anonymous callers key on address, so
  // this has to clear a whole office behind one NAT — and the e2e suite,
  // which signs in dozens of times from a single address. 100 per 15
  // minutes still turns an unbounded guessing endpoint into one worth
  // nobody's time.
  "auth-attempt": { limit: 100, windowMs: 15 * MINUTE },
  // Mail that lands in someone else's inbox, keyed on the *recipient*:
  // the thing being prevented is bombing one person's inbox, and the
  // whole passwordless sign-in flow starts with this action, so keying it
  // on the sender's address would lock out everyone behind a shared one.
  "email-send": { limit: 20, windowMs: HOUR },
  // The companion ceiling, keyed on the source: spraying one message each
  // at thousands of addresses never trips the per-recipient bucket. Set
  // far above any human's use of a sign-in form.
  "email-source": { limit: 200, windowMs: HOUR },
  // Each one launches Chromium.
  export: { limit: 30, windowMs: HOUR },
  // Account creation, including the onboarding claim path.
  signup: { limit: 50, windowMs: HOUR },
  // Up to 10 MB apiece, and each one feeds the AI pipeline.
  upload: { limit: 20, windowMs: HOUR },
};

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
};

// Vercel sets x-forwarded-for and x-real-ip; the leftmost entry is the
// client as seen by the edge. A caller can send their own header, but on
// Vercel the platform overwrites it, so this is the client address rather
// than a value the client picked.
export async function callerIp(): Promise<string> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  return headerList.get("x-real-ip") ?? "unknown";
}

// Signed-in callers are limited per account, so one office behind a single
// NAT address is not one shared budget. Anonymous callers fall back to the
// address, which is all there is.
export async function callerKey(): Promise<string> {
  const session = await getSession();
  const userId = session?.user?.id;
  return userId ? `user:${userId}` : `ip:${await callerIp()}`;
}

export async function consumeRateLimit(
  bucket: RateLimitBucket,
  key: string,
): Promise<RateLimitResult> {
  const { limit, windowMs } = POLICIES[bucket];
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const resetAt = windowStart + windowMs;

  await connectToDatabase();

  // One atomic upsert: the increment and the creation are the same
  // operation, so two concurrent requests cannot both read a stale count.
  const doc = await RateLimitModel.findOneAndUpdate(
    { _id: `${bucket}:${key}:${windowStart}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(resetAt) } },
    { upsert: true, returnDocument: "after" },
  ).lean();

  const count: number = doc?.count ?? 1;

  return {
    allowed: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
  };
}

// Reads the current window without incrementing it. The auth buckets use
// this so that only *failed* attempts cost budget: a person signing in
// correctly thirty times (or a test suite doing the same) is not the
// thing being limited, and charging them for it locks out the legitimate
// case long before it inconveniences anyone guessing.
export async function peekRateLimit(
  bucket: RateLimitBucket,
  key: string,
): Promise<RateLimitResult> {
  const { limit, windowMs } = POLICIES[bucket];
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const resetAt = windowStart + windowMs;

  await connectToDatabase();

  const doc = await RateLimitModel.findById(`${bucket}:${key}:${windowStart}`).lean();
  const count: number = doc?.count ?? 0;

  return {
    allowed: count < limit,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
  };
}

export async function peekRateLimitForCaller(bucket: RateLimitBucket): Promise<RateLimitResult> {
  return peekRateLimit(bucket, await callerKey());
}

// Mail is limited on two axes at once: per recipient (don't let one
// inbox be bombed) and per source (don't let one caller spray thousands
// of addresses). Both are consumed, so neither axis can be sidestepped
// by varying the other.
export async function peekEmailRateLimit(recipient: string): Promise<RateLimitResult> {
  const perRecipient = await peekRateLimit("email-send", `email:${recipient.toLowerCase()}`);
  if (!perRecipient.allowed) {
    return perRecipient;
  }
  return peekRateLimit("email-source", `ip:${await callerIp()}`);
}

export async function consumeEmailRateLimit(recipient: string): Promise<RateLimitResult> {
  const perRecipient = await consumeRateLimit("email-send", `email:${recipient.toLowerCase()}`);
  const perSource = await consumeRateLimit("email-source", `ip:${await callerIp()}`);
  return perRecipient.allowed ? perSource : perRecipient;
}

// Convenience for the common case: limit this caller on this bucket.
export async function consumeRateLimitForCaller(bucket: RateLimitBucket): Promise<RateLimitResult> {
  return consumeRateLimit(bucket, await callerKey());
}

// A rate-limited response for Route Handlers. Retry-After is a real
// header clients and crawlers already understand, so it is worth setting
// rather than returning a bare 429.
export function rateLimitResponse(result: RateLimitResult): Response {
  return Response.json(
    { error: "Too many requests. Try again shortly." },
    {
      status: 429,
      headers: {
        "Retry-After": String(result.retryAfterSeconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": "0",
      },
    },
  );
}
