import mongoose from "mongoose";
import { headers } from "next/headers";
import "server-only";

import { getSession } from "@/lib/auth/dal";
import { logSecurityEvent } from "@/lib/auth/security-log";
import { connectToDatabase } from "@/lib/db";
import { env } from "@/lib/env";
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
  | "ai"
  | "ai-ip"
  | "anon-draft"
  | "auth-attempt"
  | "auth-attempt-account"
  | "email-reset"
  | "email-send"
  | "email-source"
  | "export"
  | "export-anon"
  | "export-docx"
  | "signup"
  | "upload";

type BucketPolicy = { limit: number; windowMs: number };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// Shared by both auth-attempt buckets: the message a refused password
// attempt shows ("Try again in 15 minutes") has to be true of either one.
const AUTH_ATTEMPT_WINDOW_MS = 15 * MINUTE;

// Deliberately per-bucket rather than one global number: an export is
// seconds of CPU, a magic-link request is an email someone else receives,
// and a failed sign-in is neither.
const POLICIES: Record<RateLimitBucket, BucketPolicy> = {
  // Each call is a model invocation billed to this account. The builder AI
  // tools need a session (spec 0007, AC-1), so the key is always `user:<id>`.
  ai: { limit: 20, windowMs: HOUR },
  // The same calls keyed on the address, so a caller with many accounts is
  // still bounded. Three accounts' worth, to clear a shared office address.
  // A cost ceiling, not a security bucket: `ai_refused` logs it.
  "ai-ip": { limit: 60, windowMs: HOUR },
  // New signed out drafts, keyed on the address. Each one is a stored
  // document nobody owns yet; saves into a draft that already exists never
  // count. Abuse prevention rather than an account attack, so it is not a
  // security bucket below.
  "anon-draft": { limit: 20, windowMs: HOUR },
  // Credential stuffing, not cost. Anonymous callers key on address, so
  // this has to clear a whole office behind one NAT — and the e2e suite,
  // which signs in dozens of times from a single address. 100 per 15
  // minutes still turns an unbounded guessing endpoint into one worth
  // nobody's time.
  "auth-attempt": { limit: 100, windowMs: AUTH_ATTEMPT_WINDOW_MS },
  // The companion ceiling, keyed on the account being guessed at: a caller
  // with many addresses never trips the bucket above. The cost is that
  // anyone can block password sign-in on an account for one window; magic
  // link and GitHub sign-in are untouched by it.
  "auth-attempt-account": { limit: 20, windowMs: AUTH_ATTEMPT_WINDOW_MS },
  // Mail that lands in someone else's inbox, keyed on the *recipient*:
  // the thing being prevented is bombing one person's inbox, and the
  // whole passwordless sign-in flow starts with this action, so keying it
  // on the sender's address would lock out everyone behind a shared one.
  "email-send": { limit: 20, windowMs: HOUR },
  // Password reset mail, apart from email-send: anyone can spend this one
  // by typing an address into the forgot password form, and that must not
  // use up the sign-in links of the person who owns it.
  "email-reset": { limit: 20, windowMs: HOUR },
  // The companion ceiling, keyed on the source: spraying one message each
  // at thousands of addresses never trips the per-recipient bucket. Set
  // far above any human's use of a sign-in form.
  "email-source": { limit: 200, windowMs: HOUR },
  // Each one launches Chromium. Signed in PDF exports (resume and cover
  // letter share it), keyed on the account.
  export: { limit: 30, windowMs: HOUR },
  // The same Chromium launch for signed out callers, keyed on the address
  // and kept lower: an address is cheap to share and costs nothing to make
  // a new draft from. Spec 0006, AC-2.
  "export-anon": { limit: 10, windowMs: HOUR },
  // DOCX is built in process with no browser, so it gets its own, higher
  // ceiling and never spends the PDF budget.
  "export-docx": { limit: 60, windowMs: HOUR },
  // Account creation, including the onboarding claim path.
  signup: { limit: 50, windowMs: HOUR },
  // Up to 10 MB apiece, and each one feeds the AI pipeline.
  upload: { limit: 20, windowMs: HOUR },
};

// Refusals on these are security events and leave a log line. The others
// are cost ceilings.
const SECURITY_BUCKETS: ReadonlySet<RateLimitBucket> = new Set<RateLimitBucket>([
  "auth-attempt",
  "auth-attempt-account",
  "email-reset",
  "email-send",
  "email-source",
  "signup",
]);

// Thrown by service code that is refused by a limit, for the action above
// it to turn into its "Too many requests" result. The service cannot
// return that result itself: its return value is the document it wrote.
export class RateLimitedError extends Error {
  readonly bucket: RateLimitBucket;

  constructor(bucket: RateLimitBucket) {
    super(`Rate limited: ${bucket}`);
    this.bucket = bucket;
    this.name = "RateLimitedError";
  }
}

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
};

// Vercel sets both x-real-ip and x-forwarded-for to the client address and
// overwrites any value the client sent, so neither is a value the caller
// picked (spec 0008, AC-3). x-real-ip comes first: it is one address, with
// no list to read the wrong end of. The leftmost x-forwarded-for entry is
// the fallback, which is also what the e2e suite sends.
//
// "unknown" keys every such caller on one shared `ip:unknown` bucket, which
// fails closed. On Vercel it should never happen, so there it leaves an
// `ip_missing` log line; off Vercel (local runs, e2e) it is normal and logs
// nothing. One request can call this several times and log several lines.
export async function callerIp(): Promise<string> {
  const headerList = await headers();
  const realIp = headerList.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  if (env.VERCEL) {
    logSecurityEvent({ event: "ip_missing" });
  }
  return "unknown";
}

// Signed-in callers are limited per account, so one office behind a single
// NAT address is not one shared budget. Anonymous callers fall back to the
// address, which is all there is.
export async function callerKey(): Promise<string> {
  const session = await getSession();
  const userId = session?.user?.id;
  return userId ? `user:${userId}` : `ip:${await callerIp()}`;
}

// `now` is the charge time. A caller that may refund passes the same value
// to refundRateLimit, so the refund finds this window even after it rolled.
export async function consumeRateLimit(
  bucket: RateLimitBucket,
  key: string,
  now: number = Date.now(),
): Promise<RateLimitResult> {
  const { limit, windowMs } = POLICIES[bucket];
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
  const allowed = count <= limit;
  if (!allowed && SECURITY_BUCKETS.has(bucket)) {
    logSecurityEvent({ event: "rate_limited", bucket });
  }

  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
  };
}

// Releases one unit back to a window. Paired with consumeRateLimit to
// make "charge only for X" atomic: reserve the budget first, then refund
// it when X turns out not to have happened. A peek-then-charge sequence
// looks equivalent and is not — concurrent callers all pass the peek
// while the count is still below the limit, and all proceed.
//
// No upsert: a refund against a window that no longer exists (it expired
// between the two calls) should do nothing, not resurrect it.
//
// `chargedAt` is the time the charge was made (see consumeRateLimit).
// Without it the refund goes to the current window, which is a different
// one when the window rolled over in between.
export async function refundRateLimit(
  bucket: RateLimitBucket,
  key: string,
  chargedAt: number = Date.now(),
): Promise<void> {
  const { windowMs } = POLICIES[bucket];
  const windowStart = Math.floor(chargedAt / windowMs) * windowMs;

  await connectToDatabase();

  await RateLimitModel.updateOne(
    { _id: `${bucket}:${key}:${windowStart}`, count: mongoose.trusted({ $gt: 0 }) },
    { $inc: { count: -1 } },
  );
}

// Mail is limited on two axes at once: per recipient (don't let one
// inbox be bombed) and per source (don't let one caller spray thousands
// of addresses). Both are consumed, so neither axis can be sidestepped
// by varying the other.
export async function consumeEmailRateLimit(
  recipient: string,
  bucket: "email-send" | "email-reset" = "email-send",
): Promise<RateLimitResult> {
  const perRecipient = await consumeRateLimit(bucket, `email:${recipient.toLowerCase()}`);
  // Short-circuit rather than charge both: a caller hammering one
  // recipient would otherwise keep spending the source budget on
  // requests that were already refused, and that budget is shared by
  // everyone behind the same address. Denying one inbox must not deny
  // password-reset mail to the person at the next desk.
  if (!perRecipient.allowed) {
    return perRecipient;
  }
  return consumeRateLimit("email-source", `ip:${await callerIp()}`);
}

// Gives back what consumeEmailRateLimit took, for the case where the
// message turned out not to be sent (requestLoginLink's own resend
// cooldown). Both axes, so the pair stays balanced.
export async function refundEmailRateLimit(recipient: string): Promise<void> {
  await refundRateLimit("email-send", `email:${recipient.toLowerCase()}`);
  await refundRateLimit("email-source", `ip:${await callerIp()}`);
}

// Charges a bucket against the caller's address specifically, ignoring
// any session. Every auth flow keys on this: a per-account limit alone is
// escapable, since signing up again is free and a new account is a new
// budget.
export async function consumeRateLimitForIp(bucket: RateLimitBucket): Promise<RateLimitResult> {
  return consumeRateLimit(bucket, `ip:${await callerIp()}`);
}

export async function refundRateLimitForIp(bucket: RateLimitBucket): Promise<void> {
  await refundRateLimit(bucket, `ip:${await callerIp()}`);
}

// Whether the caller's address still has room in a bucket, spending none
// of it. Never the gate itself: concurrent callers can all pass a peek
// (see refundRateLimit), so the consume that follows stays the real check.
// This only lets a caller skip work a refused consume would waste, such as
// storing a photo blob only to delete it again.
export async function hasRateLimitRoomForIp(bucket: RateLimitBucket): Promise<boolean> {
  const { limit, windowMs } = POLICIES[bucket];
  const windowStart = Math.floor(Date.now() / windowMs) * windowMs;

  await connectToDatabase();

  const doc = await RateLimitModel.findById(`${bucket}:ip:${await callerIp()}:${windowStart}`)
    .select("count")
    .lean();
  return (doc?.count ?? 0) < limit;
}

// The per-account half of a password attempt. Normalized the way the User
// model stores addresses, so changing the case of an email does not open a
// second budget for the same account.
function accountKey(email: string): string {
  return `email:${email.trim().toLowerCase()}`;
}

export async function consumeAccountAttempt(email: string): Promise<RateLimitResult> {
  return consumeRateLimit("auth-attempt-account", accountKey(email));
}

export async function refundAccountAttempt(email: string): Promise<void> {
  await refundRateLimit("auth-attempt-account", accountKey(email));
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
