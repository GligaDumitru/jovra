import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimitForCaller: vi.fn(),
  rateLimitResponse: vi.fn(),
}));
vi.mock("@/lib/resume/service", () => ({
  getActiveResume: vi.fn(),
  markResumeExported: vi.fn(),
  resolveLinks: vi.fn(() => []),
}));
vi.mock("@/lib/docx/render-docx", () => ({ renderResumeDocx: vi.fn() }));

import { GET } from "@/app/api/resumes/export-docx/route";
import { renderResumeDocx } from "@/lib/docx/render-docx";
import { consumeRateLimitForCaller } from "@/lib/rate-limit";
import { getActiveResume, markResumeExported } from "@/lib/resume/service";

const EXPORTED_ID = "6740000000000000000000c1";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(consumeRateLimitForCaller).mockResolvedValue({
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

  it("returns the 404 JSON when no resume resolves, including for a malformed id", async () => {
    vi.mocked(getActiveResume).mockResolvedValue(null);

    const response = await GET(
      new Request("http://localhost/api/resumes/export-docx?resumeId=zzz"),
    );

    expect(response.status).toBe(404);
    expect(markResumeExported).not.toHaveBeenCalled();
  });
});
