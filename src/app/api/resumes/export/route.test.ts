import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { APP_URL: "https://jovra.test" } }));
vi.mock("@/lib/pdf/render-pdf", () => ({ renderPdf: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimitForCaller: vi.fn(),
  rateLimitResponse: vi.fn(),
}));
vi.mock("@/lib/resume/service", () => ({
  getActiveResume: vi.fn(),
  markResumeExported: vi.fn(),
}));

import { headers } from "next/headers";

import { GET } from "@/app/api/resumes/export/route";
import { renderPdf } from "@/lib/pdf/render-pdf";
import { consumeRateLimitForCaller, rateLimitResponse } from "@/lib/rate-limit";
import { getActiveResume, markResumeExported } from "@/lib/resume/service";

const EXPORTED_ID = "6740000000000000000000c1";
const REQUESTED_ID = "6740000000000000000000b2";

function resume(overrides: Record<string, unknown> = {}) {
  return { _id: EXPORTED_ID, personalDetails: { fullName: "Ada Lovelace" }, ...overrides };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(consumeRateLimitForCaller).mockResolvedValue({
    allowed: true,
    limit: 30,
    remaining: 29,
    retryAfterSeconds: 0,
  });
  vi.mocked(headers).mockResolvedValue(new Headers({ cookie: "session=abc" }) as never);
  vi.mocked(renderPdf).mockResolvedValue(Buffer.from("%PDF") as never);
  vi.mocked(markResumeExported).mockResolvedValue(undefined);
});

describe("GET /api/resumes/export", () => {
  // covers: AC-11
  it("stamps the resume it actually exported when no id is in the query string", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);

    const response = await GET(new Request("http://localhost/api/resumes/export"));

    expect(response.status).toBe(200);
    expect(getActiveResume).toHaveBeenCalledWith(undefined);
    expect(markResumeExported).toHaveBeenCalledWith(EXPORTED_ID);
  });

  // covers: AC-11
  it("stamps the resolved document id, not the raw query parameter", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(
      resume({ _id: { toString: () => EXPORTED_ID } }) as never,
    );

    await GET(new Request(`http://localhost/api/resumes/export?resumeId=${REQUESTED_ID}`));

    expect(getActiveResume).toHaveBeenCalledWith(REQUESTED_ID);
    expect(markResumeExported).toHaveBeenCalledWith(EXPORTED_ID);
  });

  // covers: AC-5
  it("returns the 404 JSON for a malformed id, the same as an unknown one, and renders nothing", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(null);

    const response = await GET(new Request("http://localhost/api/resumes/export?resumeId=zzz"));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "No resume to export yet" });
    expect(renderPdf).not.toHaveBeenCalled();
    expect(markResumeExported).not.toHaveBeenCalled();
  });

  it("points the print page at the requested resume and forwards the caller's cookie", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);

    await GET(new Request(`http://localhost/api/resumes/export?resumeId=${REQUESTED_ID}`));

    expect(renderPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        url: `https://jovra.test/print/resume?resumeId=${REQUESTED_ID}`,
        cookieHeader: "session=abc",
      }),
    );
  });

  it("uses the stored page format and converts a custom margin from inches to pixels", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(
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
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);

    const response = await GET(new Request("http://localhost/api/resumes/export"));

    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="Ada-Lovelace.pdf"',
    );
  });

  it("still returns the PDF when stamping the export fails", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(resume() as never);
    vi.mocked(markResumeExported).mockRejectedValue(new Error("db down"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await GET(new Request("http://localhost/api/resumes/export"));

    expect(response.status).toBe(200);
    consoleError.mockRestore();
  });

  it("refuses before reading any resume when the export limit is used up", async () => {
    const limited = { allowed: false, limit: 30, remaining: 0, retryAfterSeconds: 60 };
    vi.mocked(consumeRateLimitForCaller).mockResolvedValue(limited);
    vi.mocked(rateLimitResponse).mockReturnValue(new Response(null, { status: 429 }));

    const response = await GET(new Request("http://localhost/api/resumes/export"));

    expect(response.status).toBe(429);
    expect(rateLimitResponse).toHaveBeenCalledWith(limited);
    expect(getActiveResume).not.toHaveBeenCalled();
    expect(renderPdf).not.toHaveBeenCalled();
  });
});
