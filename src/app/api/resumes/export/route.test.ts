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
  getExportTarget: vi.fn(),
  markResumeExported: vi.fn(),
}));

import { headers } from "next/headers";

import { GET, maxDuration } from "@/app/api/resumes/export/route";
import { getSession } from "@/lib/auth/dal";
import { acquireExportLease, releaseExportLease } from "@/lib/pdf/export-lease";
import { renderPdf } from "@/lib/pdf/render-pdf";
import { consumeRateLimit, rateLimitResponse, refundRateLimit } from "@/lib/rate-limit";
import { getExportTarget, markResumeExported } from "@/lib/resume/service";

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

describe("GET /api/resumes/export", () => {
  // covers: AC-11
  it("stamps the resume it actually exported when no id is in the query string", async () => {
    vi.mocked(getExportTarget).mockResolvedValue(resume() as never);

    const response = await GET(new Request("http://localhost/api/resumes/export"));

    expect(response.status).toBe(200);
    expect(getExportTarget).toHaveBeenCalledWith(undefined);
    expect(markResumeExported).toHaveBeenCalledWith(EXPORTED_ID);
  });

  // covers: AC-11
  it("stamps the resolved document id, not the raw query parameter", async () => {
    vi.mocked(getExportTarget).mockResolvedValue(
      resume({ _id: { toString: () => EXPORTED_ID } }) as never,
    );

    await GET(new Request(`http://localhost/api/resumes/export?resumeId=${REQUESTED_ID}`));

    expect(getExportTarget).toHaveBeenCalledWith(REQUESTED_ID);
    expect(markResumeExported).toHaveBeenCalledWith(EXPORTED_ID);
  });

  // covers: AC-5, spec 0006 AC-14
  it("returns the 404 JSON for a malformed id, the same as an unknown one, and renders nothing", async () => {
    vi.mocked(getExportTarget).mockResolvedValue(null);

    const response = await GET(new Request("http://localhost/api/resumes/export?resumeId=zzz"));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "No resume to export yet" });
    expect(renderPdf).not.toHaveBeenCalled();
    expect(markResumeExported).not.toHaveBeenCalled();
    // A resume that does not exist keeps its charge (spec 0006, AC-14).
    expect(consumeRateLimit).toHaveBeenCalledTimes(1);
    expect(refundRateLimit).not.toHaveBeenCalled();
  });

  it("points the print page at the requested resume and forwards the caller's cookie", async () => {
    vi.mocked(getExportTarget).mockResolvedValue(resume() as never);

    await GET(new Request(`http://localhost/api/resumes/export?resumeId=${REQUESTED_ID}`));

    expect(renderPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        url: `https://jovra.test/print/resume?resumeId=${REQUESTED_ID}`,
        cookieHeader: "authjs.session-token=abc",
        logFormat: "pdf",
      }),
    );
  });

  it("uses the stored page format and converts a custom margin from inches to pixels", async () => {
    vi.mocked(getExportTarget).mockResolvedValue(
      resume({ layoutSettings: { pageFormat: "letter", marginTopBottom: 0.5 } }) as never,
    );

    await GET(new Request("http://localhost/api/resumes/export"));

    expect(renderPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://jovra.test/print/resume",
        format: "letter",
        topBottomMarginPx: 48,
      }),
    );
  });

  it("returns the PDF as a download named after the resume", async () => {
    vi.mocked(getExportTarget).mockResolvedValue(resume() as never);

    const response = await GET(new Request("http://localhost/api/resumes/export"));

    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="Ada-Lovelace.pdf"',
    );
  });

  it("still returns the PDF when stamping the export fails", async () => {
    vi.mocked(getExportTarget).mockResolvedValue(resume() as never);
    vi.mocked(markResumeExported).mockRejectedValue(new Error("db down"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await GET(new Request("http://localhost/api/resumes/export"));

    expect(response.status).toBe(200);
    consoleError.mockRestore();
  });

  it("refuses before reading any resume when the export limit is used up", async () => {
    const limited = { allowed: false, limit: 30, remaining: 0, retryAfterSeconds: 60 };
    vi.mocked(consumeRateLimit).mockResolvedValue(limited);
    vi.mocked(rateLimitResponse).mockReturnValue(new Response(null, { status: 429 }));

    const response = await GET(new Request("http://localhost/api/resumes/export"));

    expect(response.status).toBe(429);
    expect(rateLimitResponse).toHaveBeenCalledWith(limited);
    expect(getExportTarget).not.toHaveBeenCalled();
    expect(renderPdf).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-1
  it("refuses a cross site request before any budget, lookup or render", async () => {
    const response = await GET(
      new Request("http://localhost/api/resumes/export", {
        headers: { "Sec-Fetch-Site": "cross-site" },
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "cross_site" });
    expect(consumeRateLimit).not.toHaveBeenCalled();
    expect(getExportTarget).not.toHaveBeenCalled();
    expect(renderPdf).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-2
  it("charges a signed in caller's PDF to the export bucket on their account", async () => {
    vi.mocked(getExportTarget).mockResolvedValue(resume() as never);

    await GET(new Request("http://localhost/api/resumes/export"));

    expect(consumeRateLimit).toHaveBeenCalledWith("export", "user:u1", expect.any(Number));
  });

  // covers: spec 0006 AC-14 (changed from a refund on 2026-12-16)
  it("keeps the unit when no resume is found, and takes no lease", async () => {
    vi.mocked(getExportTarget).mockResolvedValue(null);

    await GET(new Request("http://localhost/api/resumes/export?resumeId=zzz"));

    expect(consumeRateLimit).toHaveBeenCalledWith("export", "user:u1", expect.any(Number));
    expect(refundRateLimit).not.toHaveBeenCalled();
    expect(acquireExportLease).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-15
  it("answers 503 busy and renders nothing while two renders hold the instance", async () => {
    vi.mocked(getExportTarget).mockResolvedValue(resume() as never);
    const far = Date.now() + 60_000;
    globalThis.__jovraRenderSlots = [
      { id: Symbol("a"), expiresAt: far },
      { id: Symbol("b"), expiresAt: far },
    ];
    try {
      const response = await GET(new Request("http://localhost/api/resumes/export"));

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: "busy" });
      expect(renderPdf).not.toHaveBeenCalled();
      expect(refundRateLimit).toHaveBeenCalledWith("export", "user:u1", expect.any(Number));
      expect(releaseExportLease).toHaveBeenCalledWith("user:u1", "lease-token");
    } finally {
      globalThis.__jovraRenderSlots = undefined;
    }
  });

  // covers: spec 0006 AC-4
  it("holds the caller's lease around the render and releases it after", async () => {
    vi.mocked(getExportTarget).mockResolvedValue(resume() as never);

    await GET(new Request("http://localhost/api/resumes/export"));

    expect(acquireExportLease).toHaveBeenCalledWith("user:u1");
    expect(releaseExportLease).toHaveBeenCalledWith("user:u1", "lease-token");
    expect(vi.mocked(renderPdf).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(releaseExportLease).mock.invocationCallOrder[0],
    );
  });

  // covers: spec 0006 AC-5
  it("allows the function 60 seconds, the lease length", () => {
    expect(maxDuration).toBe(60);
  });
});
