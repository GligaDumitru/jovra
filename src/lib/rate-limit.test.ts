import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/db", () => ({ connectToDatabase: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/models/RateLimit", () => ({
  RateLimitModel: { findOneAndUpdate: vi.fn(), findById: vi.fn() },
}));

import { getSession } from "@/lib/auth/dal";
import {
  callerIp,
  callerKey,
  consumeEmailRateLimit,
  consumeRateLimit,
  peekRateLimit,
  rateLimitResponse,
} from "@/lib/rate-limit";
import { RateLimitModel } from "@/models/RateLimit";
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
  it("takes the leftmost x-forwarded-for entry, which is the client as the edge saw it", async () => {
    vi.mocked(headers).mockResolvedValue(
      headerJar({ "x-forwarded-for": "203.0.113.7, 70.41.3.18, 150.172.238.178" }) as never,
    );
    expect(await callerIp()).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip, then to a constant", async () => {
    vi.mocked(headers).mockResolvedValue(headerJar({ "x-real-ip": "198.51.100.4" }) as never);
    expect(await callerIp()).toBe("198.51.100.4");

    vi.mocked(headers).mockResolvedValue(headerJar({}) as never);
    expect(await callerIp()).toBe("unknown");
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

  it("refuses once the recipient's own budget is spent", async () => {
    countReturns(21);
    await expect(consumeEmailRateLimit("ada@example.com")).resolves.toMatchObject({
      allowed: false,
    });
  });
});

describe("peekRateLimit", () => {
  function storedCount(count: number | null) {
    vi.mocked(RateLimitModel.findById).mockReturnValue({
      lean: vi.fn().mockResolvedValue(count === null ? null : { count }),
    } as never);
  }

  // The auth buckets charge only for failures, so they need to ask
  // "is there budget left" without spending any.
  it("reports the remaining budget without incrementing anything", async () => {
    storedCount(4);

    const result = await peekRateLimit("email-send", "ip:1.2.3.4");

    expect(result).toMatchObject({ allowed: true, limit: 20, remaining: 16 });
    expect(RateLimitModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("is already exhausted at the limit, since no further attempt would fit", async () => {
    storedCount(20);
    await expect(peekRateLimit("email-send", "ip:1.2.3.4")).resolves.toMatchObject({
      allowed: false,
      remaining: 0,
    });
  });

  it("treats an absent window as a full budget", async () => {
    storedCount(null);
    await expect(peekRateLimit("ai", "user:u1")).resolves.toMatchObject({
      allowed: true,
      remaining: 20,
    });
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
