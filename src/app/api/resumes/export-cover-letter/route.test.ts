import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { APP_URL: "https://jovra.test" } }));
vi.mock("@/lib/pdf/render-pdf", () => ({ renderPdf: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/auth/security-log", () => ({ logSecurityEvent: vi.fn() }));
vi.mock("@/lib/pdf/export-lease", () => ({
  EXPORT_LEASE_MS: 60_000,
  acquireExportLease: vi.fn(),
  releaseExportLease: vi.fn(),
}));
vi.mock("@/i18n/request", () => ({ LOCALE_COOKIE: "locale" }));
vi.mock("@/lib/rate-limit", () => ({
  callerIp: vi.fn(),
  consumeRateLimit: vi.fn(),
  refundRateLimit: vi.fn(),
  rateLimitResponse: vi.fn(),
}));
vi.mock("@/lib/resume/service", () => ({
  getActiveResume: vi.fn(),
  markResumeExported: vi.fn(),
}));

import { headers } from "next/headers";

import { GET, maxDuration } from "@/app/api/resumes/export-cover-letter/route";
import { getSession } from "@/lib/auth/dal";
import { logSecurityEvent } from "@/lib/auth/security-log";
import { acquireExportLease, releaseExportLease } from "@/lib/pdf/export-lease";
import { renderPdf } from "@/lib/pdf/render-pdf";
import { RenderTimeoutError } from "@/lib/pdf/render-timeout";
import { callerIp, consumeRateLimit, rateLimitResponse, refundRateLimit } from "@/lib/rate-limit";
import { getActiveResume, markResumeExported } from "@/lib/resume/service";

const EXPORTED_ID = "6740000000000000000000c1";
const REQUESTED_ID = "6740000000000000000000b2";

function resume(overrides: Record<string, unknown> = {}) {
  return { _id: EXPORTED_ID, personalDetails: { fullName: "Ada Lovelace" }, ...overrides };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
  vi.mocked(consumeRateLimit).mockResolvedValue({
    allowed: true,
    limit: 30,
    remaining: 29,
    retryAfterSeconds: 0,
  });
  vi.mocked(headers).mockResolvedValue(
    new Headers({ cookie: "_ga=GA1.2; authjs.session-token=abc; other=1" }) as never,
  );
  vi.mocked(acquireExportLease).mockResolvedValue("lease-token");
  vi.mocked(renderPdf).mockResolvedValue(Buffer.from("%PDF") as never);
  vi.mocked(markResumeExported).mockResolvedValue(undefined);
});

describe("GET /api/resumes/export-cover-letter", () => {
  // covers: AC-11
  it("stamps the resume it actually exported when no id is in the query string", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);

    const response = await GET(new Request("http://localhost/api/resumes/export-cover-letter"));

    expect(response.status).toBe(200);
    expect(getActiveResume).toHaveBeenCalledWith(undefined);
    expect(markResumeExported).toHaveBeenCalledWith(EXPORTED_ID);
  });

  // covers: AC-11
  it("stamps the resolved document id, not the raw query parameter", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(
      resume({ _id: { toString: () => EXPORTED_ID } }) as never,
    );

    await GET(
      new Request(`http://localhost/api/resumes/export-cover-letter?resumeId=${REQUESTED_ID}`),
    );

    expect(getActiveResume).toHaveBeenCalledWith(REQUESTED_ID);
    expect(markResumeExported).toHaveBeenCalledWith(EXPORTED_ID);
  });

  // covers: AC-5, spec 0006 AC-14
  it("returns the 404 JSON for a malformed id, the same as an unknown one, and renders nothing", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(null);

    const response = await GET(
      new Request("http://localhost/api/resumes/export-cover-letter?resumeId=zzz"),
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "No cover letter to export yet" });
    expect(renderPdf).not.toHaveBeenCalled();
    expect(markResumeExported).not.toHaveBeenCalled();
    // A resume that does not exist keeps its charge (spec 0006, AC-14).
    expect(consumeRateLimit).toHaveBeenCalledTimes(1);
    expect(refundRateLimit).not.toHaveBeenCalled();
  });

  it("points the cover letter print page at the requested resume with its fixed margin", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);

    await GET(
      new Request(`http://localhost/api/resumes/export-cover-letter?resumeId=${REQUESTED_ID}`),
    );

    expect(renderPdf).toHaveBeenCalledWith({
      url: `https://jovra.test/print/cover-letter?resumeId=${REQUESTED_ID}`,
      cookieHeader: "authjs.session-token=abc",
      logFormat: "cover_letter_pdf",
      topBottomMarginPx: 56,
    });
  });

  it("returns the PDF as a download named after the resume", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);

    const response = await GET(new Request("http://localhost/api/resumes/export-cover-letter"));

    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="Ada-Lovelace-cover-letter.pdf"',
    );
  });

  it("still returns the PDF when stamping the export fails", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);
    vi.mocked(markResumeExported).mockRejectedValue(new Error("db down"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await GET(new Request("http://localhost/api/resumes/export-cover-letter"));

    expect(response.status).toBe(200);
    consoleError.mockRestore();
  });

  it("refuses before reading any resume when the export limit is used up", async () => {
    const limited = { allowed: false, limit: 30, remaining: 0, retryAfterSeconds: 60 };
    vi.mocked(consumeRateLimit).mockResolvedValue(limited);
    vi.mocked(rateLimitResponse).mockReturnValue(new Response(null, { status: 429 }));

    const response = await GET(new Request("http://localhost/api/resumes/export-cover-letter"));

    expect(response.status).toBe(429);
    expect(rateLimitResponse).toHaveBeenCalledWith(limited);
    expect(getActiveResume).not.toHaveBeenCalled();
    expect(renderPdf).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-1
  it("refuses a cross site request with 403 before any budget, lookup or render", async () => {
    const response = await GET(
      new Request("http://localhost/api/resumes/export-cover-letter", {
        headers: { "Sec-Fetch-Site": "cross-site" },
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "cross_site" });
    expect(consumeRateLimit).not.toHaveBeenCalled();
    expect(getActiveResume).not.toHaveBeenCalled();
    expect(renderPdf).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith({
      event: "export_refused",
      reason: "cross_site",
      format: "cover_letter_pdf",
    });
  });

  // covers: spec 0006 AC-2
  it("charges a signed out caller to the anonymous PDF bucket on their address", async () => {
    vi.mocked(getSession).mockResolvedValue(null as never);
    vi.mocked(callerIp).mockResolvedValue("203.0.113.9");
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);

    await GET(new Request("http://localhost/api/resumes/export-cover-letter"));

    expect(consumeRateLimit).toHaveBeenCalledWith(
      "export-anon",
      "ip:203.0.113.9",
      expect.any(Number),
    );
    expect(acquireExportLease).toHaveBeenCalledWith("ip:203.0.113.9");
  });

  // covers: spec 0006 AC-2 (resume and cover letter share one PDF budget)
  it("charges a signed in caller to the same export bucket as the resume PDF", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);

    await GET(new Request("http://localhost/api/resumes/export-cover-letter"));

    expect(consumeRateLimit).toHaveBeenCalledWith("export", "user:u1", expect.any(Number));
  });

  // covers: spec 0006 AC-3, AC-4
  it("answers 409 and refunds when the caller already has a PDF export running", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);
    vi.mocked(acquireExportLease).mockResolvedValue(null);

    const response = await GET(new Request("http://localhost/api/resumes/export-cover-letter"));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "already_running" });
    expect(refundRateLimit).toHaveBeenCalledWith("export", "user:u1", expect.any(Number));
    expect(renderPdf).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-4
  it("releases its own lease after the render", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);

    await GET(new Request("http://localhost/api/resumes/export-cover-letter"));

    expect(releaseExportLease).toHaveBeenCalledWith("user:u1", "lease-token");
    expect(vi.mocked(renderPdf).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(releaseExportLease).mock.invocationCallOrder[0],
    );
  });

  // covers: spec 0006 AC-5
  it("answers 504 on a render timeout, keeps the charge and still releases the lease", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);
    vi.mocked(renderPdf).mockRejectedValue(new RenderTimeoutError());

    const response = await GET(new Request("http://localhost/api/resumes/export-cover-letter"));

    expect(response.status).toBe(504);
    expect(await response.json()).toEqual({ error: "timeout" });
    expect(refundRateLimit).not.toHaveBeenCalled();
    expect(releaseExportLease).toHaveBeenCalledWith("user:u1", "lease-token");
    expect(logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "export_failed",
        reason: "timeout",
        format: "cover_letter_pdf",
      }),
    );
  });

  // covers: spec 0006 AC-5
  it("allows the function 60 seconds, the lease length", () => {
    expect(maxDuration).toBe(60);
  });
});
