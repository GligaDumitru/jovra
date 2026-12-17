import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));
vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn().mockResolvedValue(undefined) }));
const env = vi.hoisted(() => ({ VERCEL: undefined as string | undefined }));
vi.mock("@/lib/env", () => ({ env }));
vi.mock("@/models/RateLimit", () => ({
  RateLimitModel: { findById: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn() },
}));

import { getSession } from "@/lib/auth/dal";
import { logSecurityEvent } from "@/lib/auth/security-log";
import {
  callerIp,
  callerKey,
  consumeAccountAttempt,
  consumeEmailRateLimit,
  consumeRateLimit,
  consumeRateLimitForIp,
  hasRateLimitRoomForIp,
  RateLimitedError,
  rateLimitResponse,
  refundAccountAttempt,
  refundEmailRateLimit,
  refundRateLimit,
  refundRateLimitForIp,
} from "@/lib/rate-limit";
import { RateLimitModel } from "@/models/RateLimit";
import mongoose from "mongoose";
import { headers } from "next/headers";

function headerJar(values: Record<string, string>) {
  return { get: (name: string) => values[name] ?? null };
}

// The limiter reads the count back out of the upsert, so the mock stands
// in for "this is the nth request in the window".
function countReturns(count: number) {
  vi.mocked(RateLimitModel.findOneAndUpdate).mockReturnValue({
    lean: vi.fn().mockResolvedValue({ count }),
  } as never);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(headers).mockResolvedValue(headerJar({}) as never);
  vi.mocked(getSession).mockResolvedValue(null as never);
});

describe("callerIp", () => {
  // covers: spec 0008 AC-3, the "no x-real-ip" case
  it("takes the leftmost x-forwarded-for entry when there is no x-real-ip", async () => {
    vi.mocked(headers).mockResolvedValue(
      headerJar({ "x-forwarded-for": "203.0.113.7, 70.41.3.18, 150.172.238.178" }) as never,
    );
    expect(await callerIp()).toBe("203.0.113.7");
  });

  // covers: spec 0008 AC-3, the spoofing case
  it("prefers x-real-ip over a client supplied x-forwarded-for", async () => {
    vi.mocked(headers).mockResolvedValue(
      headerJar({ "x-forwarded-for": "1.2.3.4", "x-real-ip": "198.51.100.4" }) as never,
    );
    expect(await callerIp()).toBe("198.51.100.4");
  });

  it("reads x-real-ip alone", async () => {
    vi.mocked(headers).mockResolvedValue(headerJar({ "x-real-ip": "198.51.100.4" }) as never);
    expect(await callerIp()).toBe("198.51.100.4");
  });

  // covers: spec 0008 AC-3
  it("returns unknown with no address, logging nothing off Vercel", async () => {
    env.VERCEL = undefined;
    vi.mocked(headers).mockResolvedValue(headerJar({ "x-forwarded-for": " , " }) as never);
    expect(await callerIp()).toBe("unknown");
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  // covers: spec 0008 AC-3
  it("logs ip_missing when there is no address on Vercel", async () => {
    env.VERCEL = "1";
    try {
      expect(await callerIp()).toBe("unknown");
    } finally {
      env.VERCEL = undefined;
    }
    expect(logSecurityEvent).toHaveBeenCalledWith({ event: "ip_missing" });
  });

  it("does not log on Vercel when an address is present", async () => {
    env.VERCEL = "1";
    vi.mocked(headers).mockResolvedValue(headerJar({ "x-real-ip": "198.51.100.4" }) as never);
    try {
      await callerIp();
    } finally {
      env.VERCEL = undefined;
    }
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });
});

describe("callerKey", () => {
  // Otherwise one office behind a single NAT address shares one budget.
  it("keys a signed-in caller on their account, not their address", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(headers).mockResolvedValue(headerJar({ "x-real-ip": "198.51.100.4" }) as never);

    expect(await callerKey()).toBe("user:u1");
  });

  it("keys an anonymous caller on their address", async () => {
    vi.mocked(headers).mockResolvedValue(headerJar({ "x-real-ip": "198.51.100.4" }) as never);
    expect(await callerKey()).toBe("ip:198.51.100.4");
  });
});

describe("consumeRateLimit", () => {
  it("allows a request at the limit and refuses the one after it", async () => {
    countReturns(20);
    await expect(consumeRateLimit("email-send", "ip:1.2.3.4")).resolves.toMatchObject({
      allowed: true,
      remaining: 0,
    });

    countReturns(21);
    await expect(consumeRateLimit("email-send", "ip:1.2.3.4")).resolves.toMatchObject({
      allowed: false,
      remaining: 0,
    });
  });

  it("reports how much of the budget is left", async () => {
    countReturns(3);
    const result = await consumeRateLimit("export", "user:u1");
    expect(result).toMatchObject({ allowed: true, limit: 30, remaining: 27 });
  });

  // One atomic upsert is the whole point: two concurrent requests must not
  // both read a stale count and both be allowed through.
  it("increments and creates in a single upsert keyed by bucket, caller and window", async () => {
    countReturns(1);
    await consumeRateLimit("ai", "user:u1");

    const [filter, update, options] = vi.mocked(RateLimitModel.findOneAndUpdate).mock
      .calls[0] as unknown as [
      { _id: string },
      { $inc: { count: number }; $setOnInsert: { expiresAt: Date } },
      Record<string, unknown>,
    ];
    expect(filter._id).toMatch(/^ai:user:u1:\d+$/);
    expect(update).toMatchObject({ $inc: { count: 1 } });
    expect(update.$setOnInsert.expiresAt).toBeInstanceOf(Date);
    expect(options).toMatchObject({ upsert: true, returnDocument: "after" });
  });

  it("puts separate buckets and separate callers in separate windows", async () => {
    countReturns(1);
    await consumeRateLimit("ai", "user:u1");
    await consumeRateLimit("ai", "user:u2");
    await consumeRateLimit("export", "user:u1");

    const ids = vi
      .mocked(RateLimitModel.findOneAndUpdate)
      .mock.calls.map(([filter]) => String((filter as unknown as { _id: string })._id));
    expect(new Set(ids).size).toBe(3);
  });

  it("rolls the window id forward with time", async () => {
    countReturns(1);
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
      await consumeRateLimit("export", "user:u1");
      vi.setSystemTime(new Date("2026-01-01T02:00:00Z"));
      await consumeRateLimit("export", "user:u1");
    } finally {
      vi.useRealTimers();
    }

    const [first, second] = vi
      .mocked(RateLimitModel.findOneAndUpdate)
      .mock.calls.map(([filter]) => String((filter as unknown as { _id: string })._id));
    expect(first).not.toBe(second);
  });

  it("treats a missing document as the first request rather than failing open", async () => {
    vi.mocked(RateLimitModel.findOneAndUpdate).mockReturnValue({
      lean: vi.fn().mockResolvedValue(null),
    } as never);

    await expect(consumeRateLimit("ai", "user:u1")).resolves.toMatchObject({ allowed: true });
  });
});

describe("consumeEmailRateLimit", () => {
  // Two axes, because either one alone has a hole: per-recipient misses a
  // caller spraying one message each at thousands of addresses, and
  // per-source would lock out everyone behind a shared connection — the
  // passwordless sign-in flow starts with a mail send.
  it("charges the recipient and the source in the same call", async () => {
    countReturns(1);
    vi.mocked(headers).mockResolvedValue(headerJar({ "x-real-ip": "198.51.100.4" }) as never);

    await consumeEmailRateLimit("Ada@Example.com");

    const ids = vi
      .mocked(RateLimitModel.findOneAndUpdate)
      .mock.calls.map(([filter]) => String((filter as unknown as { _id: string })._id));
    expect(ids[0]).toMatch(/^email-send:email:ada@example\.com:\d+$/);
    expect(ids[1]).toMatch(/^email-source:ip:198\.51\.100\.4:\d+$/);
  });

  it("keeps password reset mail out of the sign-in link budget", async () => {
    countReturns(1);
    await consumeEmailRateLimit("ada@example.com", "email-reset");
    expect(chargedIds()[0]).toMatch(/^email-reset:email:ada@example\.com:\d+$/);
    expect(chargedIds()[1]).toMatch(/^email-source:/);
  });

  it("refuses once the recipient's own budget is spent", async () => {
    countReturns(21);
    await expect(consumeEmailRateLimit("ada@example.com")).resolves.toMatchObject({
      allowed: false,
    });
  });

  // Otherwise hammering one inbox drains a budget shared by everyone
  // behind the same address, and the person at the next desk stops
  // receiving password-reset mail.
  it("stops charging the source once the recipient has already been refused", async () => {
    countReturns(21);

    await consumeEmailRateLimit("ada@example.com");

    const buckets = vi
      .mocked(RateLimitModel.findOneAndUpdate)
      .mock.calls.map(
        ([filter]) => String((filter as unknown as { _id: string })._id).split(":")[0],
      );
    expect(buckets).toEqual(["email-send"]);
  });
});

describe("refundRateLimit", () => {
  // The pairing that makes "charge only for failures" safe: reserve
  // first, give it back if the thing being charged for did not happen.
  // A peek-then-charge sequence reads as equivalent and is not —
  // concurrent callers all pass the peek while the count is still low.
  it("decrements the same window the charge went to", async () => {
    await refundRateLimit("auth-attempt", "ip:1.2.3.4");

    const [filter, update] = vi.mocked(RateLimitModel.updateOne).mock.calls[0] as unknown as [
      { _id: string; count: { $gt: number } },
      { $inc: { count: number } },
    ];
    expect(filter._id).toMatch(/^auth-attempt:ip:1\.2\.3\.4:\d+$/);
    expect(update).toEqual({ $inc: { count: -1 } });
  });

  // No upsert, and guarded on a positive count: a refund against a window
  // that expired in between must do nothing, not resurrect it or drive it
  // negative.
  it("never creates or underflows a window", async () => {
    await refundRateLimit("ai", "user:u1");

    const [filter, , options] = vi.mocked(RateLimitModel.updateOne).mock.calls[0];
    expect((filter as unknown as { count: unknown }).count).toEqual(mongoose.trusted({ $gt: 0 }));
    expect(options).toBeUndefined();
  });

  it("gives back both axes of an email charge", async () => {
    vi.mocked(headers).mockResolvedValue(headerJar({ "x-real-ip": "198.51.100.4" }) as never);

    await refundEmailRateLimit("Ada@Example.com");

    const ids = vi
      .mocked(RateLimitModel.updateOne)
      .mock.calls.map(([filter]) => String((filter as unknown as { _id: string })._id));
    expect(ids[0]).toMatch(/^email-send:email:ada@example\.com:\d+$/);
    expect(ids[1]).toMatch(/^email-source:ip:198\.51\.100\.4:\d+$/);
  });
});

function chargedIds() {
  return vi
    .mocked(RateLimitModel.findOneAndUpdate)
    .mock.calls.map(([filter]) => String((filter as unknown as { _id: string })._id));
}

function refundedIds() {
  return vi
    .mocked(RateLimitModel.updateOne)
    .mock.calls.map(([filter]) => String((filter as unknown as { _id: string })._id));
}

describe("limits on auth flows", () => {
  // Onboarding signs its visitor in as a new user every time, so a budget
  // keyed on the session would be a new budget every time.
  it("keys on the address even when the caller is signed in", async () => {
    countReturns(1);
    vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(headers).mockResolvedValue(headerJar({ "x-real-ip": "198.51.100.4" }) as never);

    await consumeRateLimitForIp("signup");
    await refundRateLimitForIp("signup");

    expect(chargedIds()[0]).toMatch(/^signup:ip:198\.51\.100\.4:\d+$/);
    expect(refundedIds()).toEqual(chargedIds());
  });

  it("counts every spelling of one address as one account", async () => {
    countReturns(1);

    await consumeAccountAttempt(" Ada@Example.com ");
    await refundAccountAttempt("ada@example.com");

    expect(chargedIds()[0]).toMatch(/^auth-attempt-account:email:ada@example\.com:\d+$/);
    expect(refundedIds()).toEqual(chargedIds());
  });

  it("allows 20 attempts on an account and refuses the 21st", async () => {
    countReturns(20);
    await expect(consumeAccountAttempt("a@b.com")).resolves.toMatchObject({ allowed: true });
    countReturns(21);
    await expect(consumeAccountAttempt("a@b.com")).resolves.toMatchObject({ allowed: false });
  });

  it("logs a refusal with the bucket and nothing that identifies the caller", async () => {
    countReturns(21);
    await consumeAccountAttempt("a@b.com");

    expect(logSecurityEvent).toHaveBeenCalledExactlyOnceWith({
      event: "rate_limited",
      bucket: "auth-attempt-account",
    });
  });

  it("does not log an allowed attempt, or a refusal on a bucket that only caps cost", async () => {
    countReturns(1);
    await consumeAccountAttempt("a@b.com");
    countReturns(1000);
    await consumeRateLimit("export", "user:u1");

    expect(logSecurityEvent).not.toHaveBeenCalled();
  });
});

// Spec 0003 AC-7: new signed out drafts, 20 per address per hour.
describe("anon-draft bucket", () => {
  it("allows 20 new drafts an hour per address, and refuses the 21st quietly", async () => {
    vi.mocked(headers).mockResolvedValue(headerJar({ "x-forwarded-for": "203.0.113.9" }) as never);
    countReturns(20);
    expect((await consumeRateLimitForIp("anon-draft")).allowed).toBe(true);

    countReturns(21);
    expect((await consumeRateLimitForIp("anon-draft")).allowed).toBe(false);

    const [filter] = vi.mocked(RateLimitModel.findOneAndUpdate).mock.calls[0];
    expect(String((filter as unknown as { _id: string })._id)).toMatch(
      /^anon-draft:ip:203\.0\.113\.9:\d+$/,
    );
    // Abuse prevention, not an account attack: no security log line.
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  it("names its bucket on the error the service throws", () => {
    const error = new RateLimitedError("anon-draft");
    expect(error).toBeInstanceOf(Error);
    expect(error.bucket).toBe("anon-draft");
    expect(error.name).toBe("RateLimitedError");
  });
});

describe("hasRateLimitRoomForIp", () => {
  function storedCount(count: number | null) {
    const query = {
      select: vi.fn(() => query),
      lean: vi.fn().mockResolvedValue(count === null ? null : { count }),
    };
    vi.mocked(RateLimitModel.findById).mockReturnValue(query as never);
  }

  beforeEach(() => {
    vi.mocked(headers).mockResolvedValue(headerJar({ "x-forwarded-for": "203.0.113.9" }) as never);
  });

  it("has room in a window nobody has used yet", async () => {
    storedCount(null);
    expect(await hasRateLimitRoomForIp("anon-draft")).toBe(true);
    expect(vi.mocked(RateLimitModel.findById).mock.calls[0][0]).toMatch(
      /^anon-draft:ip:203\.0\.113\.9:\d+$/,
    );
  });

  it("has room below the limit and none at it", async () => {
    storedCount(19);
    expect(await hasRateLimitRoomForIp("anon-draft")).toBe(true);
    storedCount(20);
    expect(await hasRateLimitRoomForIp("anon-draft")).toBe(false);
  });

  it("spends nothing", async () => {
    storedCount(3);
    await hasRateLimitRoomForIp("anon-draft");
    expect(RateLimitModel.findOneAndUpdate).not.toHaveBeenCalled();
    expect(RateLimitModel.updateOne).not.toHaveBeenCalled();
  });
});

describe("rateLimitResponse", () => {
  it("is a 429 carrying Retry-After", async () => {
    const response = rateLimitResponse({
      allowed: false,
      limit: 20,
      remaining: 0,
      retryAfterSeconds: 900,
    });

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("900");
    expect(response.headers.get("X-RateLimit-Limit")).toBe("20");
    await expect(response.json()).resolves.toMatchObject({ error: expect.any(String) });
  });
});

// covers: spec 0006 AC-2. Anonymous PDF exports and DOCX exports each get
// their own hourly ceiling, and neither refusal writes a rate_limited line:
// the export guard already logs export_refused, a second line would repeat it.
describe("export buckets", () => {
  it.each([
    ["export", 30],
    ["export-anon", 10],
    ["export-docx", 60],
  ] as const)("allows %s up to %i an hour and refuses the next one", async (bucket, limit) => {
    countReturns(limit);
    await expect(consumeRateLimit(bucket, "ip:203.0.113.9")).resolves.toMatchObject({
      allowed: true,
      limit,
      remaining: 0,
    });

    countReturns(limit + 1);
    await expect(consumeRateLimit(bucket, "ip:203.0.113.9")).resolves.toMatchObject({
      allowed: false,
    });
  });

  it("keeps each export bucket in its own window for the same caller", async () => {
    countReturns(1);
    await consumeRateLimit("export", "ip:203.0.113.9");
    await consumeRateLimit("export-anon", "ip:203.0.113.9");
    await consumeRateLimit("export-docx", "ip:203.0.113.9");

    expect(chargedIds().map((id) => id.split(":")[0])).toEqual([
      "export",
      "export-anon",
      "export-docx",
    ]);
  });

  it("does not log a rate_limited event when an export bucket refuses", async () => {
    countReturns(1000);
    await consumeRateLimit("export-anon", "ip:203.0.113.9");
    await consumeRateLimit("export-docx", "user:u1");

    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  it("refunds an anonymous export to the same window it charged", async () => {
    countReturns(1);
    await consumeRateLimit("export-anon", "ip:203.0.113.9");
    await refundRateLimit("export-anon", "ip:203.0.113.9");

    expect(refundedIds()).toEqual(chargedIds());
  });
});

// Review 2026-12-16, finding 3: a refund that runs just after the window
// rolls over must go back to the window it was charged in, not the new one.
describe("refund across a window boundary", () => {
  it("refunds the charged window when given the charge time", async () => {
    vi.useFakeTimers();
    try {
      const hour = 60 * 60 * 1000;
      const nextWindow = Math.ceil(Date.now() / hour) * hour + hour;
      vi.setSystemTime(nextWindow - 1);
      countReturns(1);
      const chargedAt = Date.now();
      await consumeRateLimit("export", "user:u1", chargedAt);

      vi.setSystemTime(nextWindow + 1);
      await refundRateLimit("export", "user:u1", chargedAt);

      expect(refundedIds()).toEqual(chargedIds());
    } finally {
      vi.useRealTimers();
    }
  });
});
