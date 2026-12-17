import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/rate-limit", () => ({
  callerIp: vi.fn(),
  callerKey: vi.fn(),
  consumeRateLimit: vi.fn(),
  refundRateLimit: vi.fn(),
}));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));

import { chargeAi } from "@/lib/ai/charge";
import { logSecurityEvent } from "@/lib/auth/security-log";
import { callerIp, callerKey, consumeRateLimit, refundRateLimit } from "@/lib/rate-limit";

const allowed = { allowed: true, limit: 20, remaining: 19, retryAfterSeconds: 0 };
const refused = { allowed: false, limit: 20, remaining: 0, retryAfterSeconds: 60 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(callerKey).mockResolvedValue("user:u1");
  vi.mocked(callerIp).mockResolvedValue("203.0.113.7");
  vi.mocked(consumeRateLimit).mockResolvedValue(allowed);
});

// Spec 0007, AC-2.
describe("chargeAi", () => {
  it("charges the account, then the address, at one charge time", async () => {
    expect(await chargeAi("cover_letter")).toEqual({ ok: true });

    const [account, address] = vi.mocked(consumeRateLimit).mock.calls;
    expect(account.slice(0, 2)).toEqual(["ai", "user:u1"]);
    expect(address.slice(0, 2)).toEqual(["ai-ip", "ip:203.0.113.7"]);
    expect(address[2]).toBe(account[2]);
    expect(logSecurityEvent).not.toHaveBeenCalled();
  });

  it("a refused account never charges the address", async () => {
    vi.mocked(consumeRateLimit).mockResolvedValueOnce(refused);

    expect(await chargeAi("rewrite")).toEqual({ ok: false });
    expect(consumeRateLimit).toHaveBeenCalledTimes(1);
    expect(refundRateLimit).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "ai_refused",
      reason: "rate_limited",
      feature: "rewrite",
      scope: "account",
    });
  });

  it("a refused address gives the account unit back at the charge time", async () => {
    vi.mocked(consumeRateLimit).mockResolvedValueOnce(allowed).mockResolvedValueOnce(refused);

    expect(await chargeAi("critique")).toEqual({ ok: false });
    const chargedAt = vi.mocked(consumeRateLimit).mock.calls[0][2];
    expect(refundRateLimit).toHaveBeenCalledWith("ai", "user:u1", chargedAt);
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "ai_refused",
      reason: "rate_limited",
      feature: "critique",
      scope: "ip",
    });
  });

  it("with no known address, charges the account only", async () => {
    vi.mocked(callerIp).mockResolvedValue("unknown");

    expect(await chargeAi("keyword_gap")).toEqual({ ok: true });
    expect(consumeRateLimit).toHaveBeenCalledTimes(1);
    expect(consumeRateLimit).toHaveBeenCalledWith("ai", "user:u1", expect.any(Number));
  });
});
