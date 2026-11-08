import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("ai", () => ({ generateObject: vi.fn(), generateText: vi.fn() }));
vi.mock("@/lib/ai/client", () => ({ AI_MODEL: "fake-model", isAiConfigured: vi.fn() }));
vi.mock("@/lib/ai/summarize-resume", () => ({ summarizeResumeForPrompt: vi.fn(() => ({})) }));
vi.mock("@/lib/resume/service", () => ({
  getActiveResume: vi.fn(),
  resolveLinks: vi.fn(() => []),
}));
vi.mock("@/lib/rate-limit", () => ({ consumeRateLimitForCaller: vi.fn() }));

import { generateObject, generateText } from "ai";

import {
  analyzeJobDescriptionAction,
  critiqueResumeAction,
  generateCoverLetterAction,
  rewriteBulletAction,
} from "@/app/actions/ai";
import { isAiConfigured } from "@/lib/ai/client";
import { consumeRateLimitForCaller } from "@/lib/rate-limit";
import { getActiveResume } from "@/lib/resume/service";

beforeEach(() => {
  vi.resetAllMocks();
  // Reset first: the limiter defaults to "allowed" for every spec that
  // isn't about rate limiting.
  vi.mocked(consumeRateLimitForCaller).mockResolvedValue({
    allowed: true,
    limit: 20,
    remaining: 19,
    retryAfterSeconds: 0,
  });
});

// Server Actions are callable directly, so an unmetered AI action is an
// endpoint for spending this account's model budget.
describe("AI rate limiting", () => {
  it("refuses an over-limit caller before reaching the model", async () => {
    vi.mocked(consumeRateLimitForCaller).mockResolvedValue({
      allowed: false,
      limit: 20,
      remaining: 0,
      retryAfterSeconds: 900,
    });

    const result = await rewriteBulletAction("make this better");

    expect(result).toEqual({ error: "Too many requests. Try again in a little while." });
    expect(generateText).not.toHaveBeenCalled();
  });
});

describe("rewriteBulletAction", () => {
  it("reports when AI isn't configured", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(false);
    const result = await rewriteBulletAction("Did stuff");
    expect(result.error).toContain("AI_GATEWAY_API_KEY");
  });

  it("rejects blank input without calling the model", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    const result = await rewriteBulletAction("   ");
    expect(result).toEqual({ error: "Nothing to rewrite yet." });
    expect(generateText).not.toHaveBeenCalled();
  });

  it("returns the trimmed rewritten text on success", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    vi.mocked(generateText).mockResolvedValue({ text: "  Shipped a feature.  " } as never);

    const result = await rewriteBulletAction("did a thing");

    expect(result).toEqual({ data: "Shipped a feature." });
  });

  it("returns a friendly error when the provider call throws", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    vi.mocked(generateText).mockRejectedValue(new Error("provider down"));

    const result = await rewriteBulletAction("did a thing");

    expect(result).toEqual({ error: "Couldn't reach the AI provider. Try again in a moment." });
  });
});

describe("critiqueResumeAction", () => {
  it("reports when AI isn't configured", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(false);
    expect((await critiqueResumeAction()).error).toContain("AI_GATEWAY_API_KEY");
  });

  it("reports nothing to critique when there's no active resume", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    vi.mocked(getActiveResume).mockResolvedValue(null);

    const result = await critiqueResumeAction();

    expect(result).toEqual({ error: "Nothing to critique yet — fill in your resume first." });
  });

  it("returns the critique object on success", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    vi.mocked(getActiveResume).mockResolvedValue({ personalDetails: {} } as never);
    const critique = {
      clarity: { score: 8, feedback: "x" },
      impact: { score: 7, feedback: "x" },
      length: { score: 9, feedback: "x" },
      suggestions: [],
    };
    vi.mocked(generateObject).mockResolvedValue({ object: critique } as never);

    const result = await critiqueResumeAction("r1");

    expect(result).toEqual({ data: critique });
  });
});

describe("analyzeJobDescriptionAction", () => {
  it("rejects a blank job description", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    const result = await analyzeJobDescriptionAction("   ");
    expect(result).toEqual({ error: "Paste a job description first." });
  });

  it("requires an active resume", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    vi.mocked(getActiveResume).mockResolvedValue(null);

    const result = await analyzeJobDescriptionAction("We need a React expert");

    expect(result).toEqual({ error: "Fill in your resume first." });
  });

  it("returns the keyword gap on success", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    vi.mocked(getActiveResume).mockResolvedValue({ personalDetails: {} } as never);
    const gap = { matchedKeywords: ["React"], missingKeywords: ["Kubernetes"] };
    vi.mocked(generateObject).mockResolvedValue({ object: gap } as never);

    const result = await analyzeJobDescriptionAction("We need a React expert", "r1");

    expect(result).toEqual({ data: gap });
  });
});

describe("generateCoverLetterAction", () => {
  it("rejects a blank job description", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    const result = await generateCoverLetterAction("");
    expect(result).toEqual({ error: "Paste a job description first." });
  });

  it("requires an active resume", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    vi.mocked(getActiveResume).mockResolvedValue(null);

    const result = await generateCoverLetterAction("job description");

    expect(result).toEqual({ error: "Fill in your resume first — the draft is built from it." });
  });

  it("threads the tone into the system prompt when given", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    vi.mocked(getActiveResume).mockResolvedValue({ personalDetails: {} } as never);
    vi.mocked(generateText).mockResolvedValue({ text: "<p>Dear...</p>" } as never);

    await generateCoverLetterAction("job description", "r1", "brief");

    const call = vi.mocked(generateText).mock.calls[0][0] as { system: string };
    expect(call.system).toContain("Tone: brief");
  });

  it("returns the trimmed cover letter HTML on success", async () => {
    vi.mocked(isAiConfigured).mockReturnValue(true);
    vi.mocked(getActiveResume).mockResolvedValue({ personalDetails: {} } as never);
    vi.mocked(generateText).mockResolvedValue({ text: "  <p>Dear...</p>  " } as never);

    const result = await generateCoverLetterAction("job description");

    expect(result).toEqual({ data: "<p>Dear...</p>" });
  });
});
