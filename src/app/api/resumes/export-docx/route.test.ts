import { beforeEach, describe, expect, it, vi } from "vitest";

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
  resolveLinks: vi.fn(() => []),
}));
vi.mock("@/lib/docx/render-docx", () => ({ renderResumeDocx: vi.fn() }));
vi.mock("next-intl/server", async () => {
  const { enTranslations } = await import("@/lib/test/translations");
  return { getTranslations: vi.fn(enTranslations) };
});
vi.mock("@/lib/resume/document-messages", async () => {
  const { documentText } = await import("@/lib/test/translations");
  return { getDocumentText: vi.fn(async (language: "en" | "fr") => documentText(language)) };
});

import { GET } from "@/app/api/resumes/export-docx/route";
import { getSession } from "@/lib/auth/dal";
import { renderResumeDocx } from "@/lib/docx/render-docx";
import { consumeRateLimit, refundRateLimit } from "@/lib/rate-limit";
import { getActiveResume, markResumeExported } from "@/lib/resume/service";

const EXPORTED_ID = "6740000000000000000000c1";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never);
  vi.mocked(consumeRateLimit).mockResolvedValue({
    allowed: true,
    limit: 30,
    remaining: 29,
    retryAfterSeconds: 0,
  });
  vi.mocked(renderResumeDocx).mockResolvedValue(Buffer.from("docx") as never);
  vi.mocked(markResumeExported).mockResolvedValue(undefined);
});

describe("GET /api/resumes/export-docx", () => {
  // With no id in the query string the route exports the newest resume, so
  // stamping the raw parameter used to stamp a different one (or none).
  it("stamps the resume it actually exported, not the raw query parameter", async () => {
    vi.mocked(getActiveResume).mockResolvedValue({
      _id: EXPORTED_ID,
      templateId: "minimal",
      personalDetails: { fullName: "Ada" },
      employment: [],
      education: [],
      skills: [],
      customSections: [],
    } as never);

    const response = await GET(new Request("http://localhost/api/resumes/export-docx"));

    expect(response.status).toBe(200);
    expect(getActiveResume).toHaveBeenCalledWith(undefined);
    expect(markResumeExported).toHaveBeenCalledWith(EXPORTED_ID);
  });

  // covers: spec 0013 AC-7
  it("renders the DOCX in the resume's own language", async () => {
    vi.mocked(getActiveResume).mockResolvedValue({
      _id: EXPORTED_ID,
      templateId: "minimal",
      documentLanguage: "fr",
      personalDetails: { fullName: "Ada" },
      employment: [],
      education: [],
      skills: [],
      customSections: [],
    } as never);

    await GET(new Request("http://localhost/api/resumes/export-docx"));

    const input = vi.mocked(renderResumeDocx).mock.calls[0][0];
    expect(input.document.language).toBe("fr");
    expect(input.document.messages.experience).toBe("Expérience");
  });

  // covers: spec 0006 AC-14
  it("returns the 404 JSON when no resume resolves, including for a malformed id", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(null);

    const response = await GET(
      new Request("http://localhost/api/resumes/export-docx?resumeId=zzz"),
    );

    expect(response.status).toBe(404);
    expect(markResumeExported).not.toHaveBeenCalled();
    // A resume that does not exist keeps its charge (spec 0006, AC-14).
    expect(consumeRateLimit).toHaveBeenCalledTimes(1);
    expect(refundRateLimit).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-2
  it("charges its own DOCX bucket and takes no lease", async () => {
    vi.mocked(getActiveResume).mockResolvedValue({
      _id: EXPORTED_ID,
      templateId: "minimal",
      personalDetails: { fullName: "Ada" },
      employment: [],
      education: [],
      skills: [],
      customSections: [],
    } as never);

    await GET(new Request("http://localhost/api/resumes/export-docx"));

    expect(consumeRateLimit).toHaveBeenCalledWith("export-docx", "user:u1", expect.any(Number));
  });

  // covers: spec 0006 AC-3
  it("gives the unit back when the template has no DOCX export", async () => {
    vi.mocked(getActiveResume).mockResolvedValue({
      _id: EXPORTED_ID,
      templateId: "professional",
      personalDetails: { fullName: "Ada" },
    } as never);

    const response = await GET(new Request("http://localhost/api/resumes/export-docx"));

    expect(response.status).toBe(404);
    expect(refundRateLimit).toHaveBeenCalledWith("export-docx", "user:u1", expect.any(Number));
    expect(renderResumeDocx).not.toHaveBeenCalled();
  });

  // covers: spec 0006 AC-1
  it("refuses a same-site request", async () => {
    const response = await GET(
      new Request("http://localhost/api/resumes/export-docx", {
        headers: { "Sec-Fetch-Site": "same-site" },
      }),
    );
    expect(response.status).toBe(403);
    expect(consumeRateLimit).not.toHaveBeenCalled();
  });
});
