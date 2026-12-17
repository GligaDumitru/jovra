import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));
vi.mock("@/lib/pdf/export-lease", () => ({
  acquireExportLease: vi.fn(),
  releaseExportLease: vi.fn(),
}));
vi.mock("@/lib/pdf/render-slots", () => ({
  takeRenderSlot: vi.fn(),
  releaseRenderSlot: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  callerIp: vi.fn(),
  consumeRateLimit: vi.fn(),
  refundRateLimit: vi.fn(),
  rateLimitResponse: vi.fn(),
}));

import { getSession } from "@/lib/auth/dal";
import { logSecurityEvent } from "@/lib/auth/security-log";
import { isCrossSiteRequest, runExport } from "@/lib/pdf/export-guard";
import { acquireExportLease, releaseExportLease } from "@/lib/pdf/export-lease";
import { RenderBypassMissingError } from "@/lib/pdf/render-bypass-missing";
import { releaseRenderSlot, takeRenderSlot } from "@/lib/pdf/render-slots";
import { RenderTimeoutError } from "@/lib/pdf/render-timeout";
import { callerIp, consumeRateLimit, rateLimitResponse, refundRateLimit } from "@/lib/rate-limit";

const ALLOWED = { allowed: true, limit: 30, remaining: 29, retryAfterSeconds: 0 };

function request(site?: string) {
  return new Request("http://localhost/api/resumes/export", {
    headers: site === undefined ? {} : { "Sec-Fetch-Site": site },
  });
}

const SLOT = { id: Symbol("slot"), expiresAt: 0 };

const found = () => Promise.resolve({ ok: true as const, value: "resume" });
const ok = () => Promise.resolve(new Response("file"));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
  vi.mocked(callerIp).mockResolvedValue("203.0.113.7");
  vi.mocked(consumeRateLimit).mockResolvedValue(ALLOWED);
  vi.mocked(acquireExportLease).mockResolvedValue("token-1");
  vi.mocked(takeRenderSlot).mockReturnValue(SLOT);
});

describe("isCrossSiteRequest", () => {
  // covers: spec 0006 AC-1
  it.each([
    [undefined, false],
    ["none", false],
    ["same-origin", false],
    ["same-site", true],
    ["cross-site", true],
    ["something-new", true],
  ])("Sec-Fetch-Site %s → refused: %s", (site, refused) => {
    expect(isCrossSiteRequest(request(site))).toBe(refused);
  });
});

describe("runExport", () => {
  // covers: spec 0006 AC-1, AC-8
  it("refuses a cross site request with 403, charging nothing and reading no session", async () => {
    const prepare = vi.fn(found);

    const response = await runExport(request("cross-site"), "pdf", { prepare, produce: ok });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "cross_site" });
    expect(getSession).not.toHaveBeenCalled();
    expect(consumeRateLimit).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "export_refused",
      reason: "cross_site",
      format: "pdf",
    });
  });

  // covers: spec 0006 AC-2
  it.each([
    ["pdf", "user", "export", "user:u1"],
    ["cover_letter_pdf", "user", "export", "user:u1"],
    ["pdf", "anon", "export-anon", "ip:203.0.113.7"],
    ["cover_letter_pdf", "anon", "export-anon", "ip:203.0.113.7"],
    ["docx", "user", "export-docx", "user:u1"],
    ["docx", "anon", "export-docx", "ip:203.0.113.7"],
  ] as const)("charges %s for a %s caller to %s keyed %s", async (format, who, bucket, key) => {
    if (who === "anon") {
      vi.mocked(getSession).mockResolvedValue(null as never);
    }

    await runExport(request(), format, { prepare: found, produce: ok });

    expect(consumeRateLimit).toHaveBeenCalledWith(bucket, key, expect.any(Number));
    expect(getSession).toHaveBeenCalledTimes(1);
  });

  // covers: spec 0006 AC-2
  it("treats a session with no user (database unreachable) as anonymous", async () => {
    vi.mocked(getSession).mockResolvedValue({} as never);

    await runExport(request(), "pdf", { prepare: found, produce: ok });

    expect(consumeRateLimit).toHaveBeenCalledWith(
      "export-anon",
      "ip:203.0.113.7",
      expect.any(Number),
    );
  });

  // covers: spec 0006 AC-2, AC-8
  it("returns the 429 response and logs the refusal when the budget is spent", async () => {
    vi.mocked(getSession).mockResolvedValue(null as never);
    const limited = { allowed: false, limit: 10, remaining: 0, retryAfterSeconds: 90 };
    vi.mocked(consumeRateLimit).mockResolvedValue(limited);
    vi.mocked(rateLimitResponse).mockReturnValue(new Response(null, { status: 429 }));
    const prepare = vi.fn(found);

    const response = await runExport(request(), "pdf", { prepare, produce: ok });

    expect(response.status).toBe(429);
    expect(rateLimitResponse).toHaveBeenCalledWith(limited);
    expect(prepare).not.toHaveBeenCalled();
    expect(refundRateLimit).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "export_refused",
      reason: "rate_limited",
      format: "pdf",
      anon: true,
    });
  });

  // covers: spec 0006 AC-14
  it("keeps the charge and returns the route's response for a refusal with refund: false", async () => {
    const notFound = new Response(null, { status: 404 });

    const response = await runExport(request(), "pdf", {
      prepare: () => Promise.resolve({ ok: false, response: notFound, refund: false }),
      produce: ok,
    });

    expect(response).toBe(notFound);
    expect(refundRateLimit).not.toHaveBeenCalled();
    expect(acquireExportLease).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-3
  it("refunds and returns the route's response for a refusal with refund: true", async () => {
    const unsupported = new Response(null, { status: 404 });

    const response = await runExport(request(), "docx", {
      prepare: () => Promise.resolve({ ok: false, response: unsupported, refund: true }),
      produce: ok,
    });

    expect(response).toBe(unsupported);
    expect(refundRateLimit).toHaveBeenCalledWith("export-docx", "user:u1", expect.any(Number));
    expect(acquireExportLease).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-3
  it("refunds and answers 500 when the lookup throws", async () => {
    const produce = vi.fn(ok);

    const response = await runExport(request(), "docx", {
      prepare: () => Promise.reject(new TypeError("db down")),
      produce,
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "export_failed" });
    expect(refundRateLimit).toHaveBeenCalledWith("export-docx", "user:u1", expect.any(Number));
    expect(produce).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "export_failed",
      reason: "error",
      format: "docx",
      error: "TypeError",
    });
  });

  // covers: spec 0006 AC-3
  it("refunds only once when the refund itself throws", async () => {
    vi.mocked(refundRateLimit).mockRejectedValue(new Error("db down"));

    const response = await runExport(request(), "pdf", {
      prepare: () =>
        Promise.resolve({ ok: false, response: new Response(null, { status: 404 }), refund: true }),
      produce: ok,
    });

    expect(response.status).toBe(500);
    expect(refundRateLimit).toHaveBeenCalledTimes(1);
  });

  // covers: spec 0006 AC-4, AC-8
  it("answers 409, refunds and logs when the caller already has an export running", async () => {
    vi.mocked(acquireExportLease).mockResolvedValue(null);
    const produce = vi.fn(ok);

    const response = await runExport(request(), "cover_letter_pdf", { prepare: found, produce });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "already_running" });
    expect(refundRateLimit).toHaveBeenCalledWith("export", "user:u1", expect.any(Number));
    expect(produce).not.toHaveBeenCalled();
    expect(releaseExportLease).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "export_refused",
      reason: "already_running",
      format: "cover_letter_pdf",
      anon: false,
    });
  });

  // covers: spec 0006 AC-3, AC-4
  it("fails closed when the lease cannot be checked: refund, 500, no render", async () => {
    vi.mocked(acquireExportLease).mockRejectedValue(new Error("db down"));
    const produce = vi.fn(ok);

    const response = await runExport(request(), "pdf", { prepare: found, produce });

    expect(response.status).toBe(500);
    expect(refundRateLimit).toHaveBeenCalledTimes(1);
    expect(produce).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-4
  it("takes the lease after the lookup, renders, then releases its own token", async () => {
    const prepare = vi.fn(found);
    const produce = vi.fn(ok);

    const response = await runExport(request(), "pdf", { prepare, produce });

    expect(response.status).toBe(200);
    expect(produce).toHaveBeenCalledWith("resume");
    const order = (fn: { mock: { invocationCallOrder: number[] } }) =>
      fn.mock.invocationCallOrder[0];
    expect(order(prepare)).toBeLessThan(order(vi.mocked(acquireExportLease)));
    expect(order(vi.mocked(acquireExportLease))).toBeLessThan(order(produce));
    expect(order(produce)).toBeLessThan(order(vi.mocked(releaseExportLease)));
    expect(releaseExportLease).toHaveBeenCalledWith("user:u1", "token-1");
    expect(refundRateLimit).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-4
  it("takes no lease for DOCX", async () => {
    await runExport(request(), "docx", { prepare: found, produce: ok });

    expect(acquireExportLease).not.toHaveBeenCalled();
    expect(releaseExportLease).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-5, AC-8
  it("answers 504 for a render timeout, keeps the charge and still releases the lease", async () => {
    const response = await runExport(request(), "pdf", {
      prepare: found,
      produce: () => Promise.reject(new RenderTimeoutError()),
    });

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({ error: "timeout" });
    expect(refundRateLimit).not.toHaveBeenCalled();
    expect(releaseExportLease).toHaveBeenCalledWith("user:u1", "token-1");
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "export_failed",
      reason: "timeout",
      format: "pdf",
    });
  });

  // covers: spec 0006 AC-5, AC-8
  it("answers 500 for any other render error, logging only its name", async () => {
    const response = await runExport(request(), "pdf", {
      prepare: found,
      produce: () => Promise.reject(new RangeError("secret detail in the message")),
    });

    expect(response.status).toBe(500);
    expect(refundRateLimit).not.toHaveBeenCalled();
    expect(releaseExportLease).toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "export_failed",
      reason: "error",
      format: "pdf",
      error: "RangeError",
    });
    expect(JSON.stringify(vi.mocked(logSecurityEvent).mock.calls)).not.toContain("secret");
  });

  // covers: spec 0008 AC-6
  it("maps a preview with no bypass secret to export_failed, keeping the charge", async () => {
    const response = await runExport(request(), "cover_letter_pdf", {
      prepare: found,
      produce: () => Promise.reject(new RenderBypassMissingError()),
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "export_failed" });
    expect(refundRateLimit).not.toHaveBeenCalled();
    expect(releaseRenderSlot).toHaveBeenCalled();
    expect(releaseExportLease).toHaveBeenCalledWith("user:u1", "token-1");
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "export_failed",
      reason: "error",
      format: "cover_letter_pdf",
      error: "RenderBypassMissingError",
    });
  });

  // covers: spec 0006 AC-5
  it("logs a thrown non-Error as unknown", async () => {
    await runExport(request(), "docx", {
      prepare: found,
      produce: () => Promise.reject("a string"),
    });

    expect(logSecurityEvent).toHaveBeenCalledWith(expect.objectContaining({ error: "unknown" }));
  });

  // Review 2026-12-16, finding 4: a database error while reading the
  // caller or charging the budget still answers with the coded JSON 500
  // and an export_failed event, never an uncaught throw.
  it("answers a session read failure with a logged 500 and charges nothing", async () => {
    vi.mocked(getSession).mockRejectedValue(new Error("db down"));

    const response = await runExport(request(), "pdf", { prepare: found, produce: ok });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "export_failed" });
    expect(consumeRateLimit).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "export_failed",
      reason: "error",
      format: "pdf",
      error: "Error",
    });
  });

  it("answers a budget failure with a logged 500 and refunds nothing", async () => {
    vi.mocked(consumeRateLimit).mockRejectedValue(new Error("db down"));
    const prepare = vi.fn(found);

    const response = await runExport(request(), "docx", { prepare, produce: ok });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "export_failed" });
    expect(refundRateLimit).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event: "export_failed", format: "docx" }),
    );
  });

  // Review 2026-12-16, finding 3
  it("refunds to the same moment it charged, so both hit one window", async () => {
    vi.mocked(acquireExportLease).mockResolvedValue(null);

    await runExport(request(), "pdf", { prepare: found, produce: ok });

    const chargedAt = vi.mocked(consumeRateLimit).mock.calls[0][2];
    expect(typeof chargedAt).toBe("number");
    expect(vi.mocked(refundRateLimit).mock.calls[0][2]).toBe(chargedAt);
  });

  // covers: spec 0006 AC-3, AC-8, AC-15
  it("answers 503 busy when the instance has no free slot: refund, lease released, no render", async () => {
    vi.mocked(takeRenderSlot).mockReturnValue(null);
    vi.mocked(getSession).mockResolvedValue(null as never);
    const produce = vi.fn(ok);

    const response = await runExport(request(), "pdf", { prepare: found, produce });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "busy" });
    expect(response.headers.get("retry-after")).toBeNull();
    expect(produce).not.toHaveBeenCalled();
    expect(refundRateLimit).toHaveBeenCalledWith(
      "export-anon",
      "ip:203.0.113.7",
      expect.any(Number),
    );
    expect(releaseExportLease).toHaveBeenCalledTimes(1);
    expect(releaseExportLease).toHaveBeenCalledWith("ip:203.0.113.7", "token-1");
    expect(releaseRenderSlot).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "export_refused",
      reason: "busy",
      format: "pdf",
      anon: true,
    });
  });

  // covers: spec 0006 AC-15
  it("checks the lease before the slot, so a running export still gets 409", async () => {
    vi.mocked(acquireExportLease).mockResolvedValue(null);

    const response = await runExport(request(), "pdf", { prepare: found, produce: ok });

    expect(response.status).toBe(409);
    expect(takeRenderSlot).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-15
  it("releases the lease when taking the slot throws, then refunds and answers 500", async () => {
    vi.mocked(takeRenderSlot).mockImplementation(() => {
      throw new Error("boom");
    });

    const response = await runExport(request(), "pdf", { prepare: found, produce: ok });

    expect(response.status).toBe(500);
    expect(releaseExportLease).toHaveBeenCalledWith("user:u1", "token-1");
    expect(refundRateLimit).toHaveBeenCalledTimes(1);
  });

  // covers: spec 0006 AC-15
  it.each([
    ["a finished", ok],
    ["a failed", () => Promise.reject(new Error("crash"))],
    ["a timed out", () => Promise.reject(new RenderTimeoutError())],
  ])("frees the slot after %s render, before the lease", async (_kind, produce) => {
    await runExport(request(), "cover_letter_pdf", { prepare: found, produce });

    expect(releaseRenderSlot).toHaveBeenCalledWith(SLOT);
    const order = (fn: { mock: { invocationCallOrder: number[] } }) =>
      fn.mock.invocationCallOrder[0];
    expect(order(vi.mocked(takeRenderSlot))).toBeGreaterThan(order(vi.mocked(acquireExportLease)));
    expect(order(vi.mocked(releaseRenderSlot))).toBeLessThan(order(vi.mocked(releaseExportLease)));
  });

  // covers: spec 0006 AC-15
  it("takes no slot for DOCX", async () => {
    await runExport(request(), "docx", { prepare: found, produce: ok });

    expect(takeRenderSlot).not.toHaveBeenCalled();
    expect(releaseRenderSlot).not.toHaveBeenCalled();
  });
});
