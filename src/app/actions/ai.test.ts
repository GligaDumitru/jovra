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
import { AI_BULLET_MAX_CHARS, AI_JOB_DESCRIPTION_MAX_CHARS } from "@/lib/validations/ai";
import { COVER_LETTER_TONES } from "@/lib/validations/resume";

const RESUME_ID = "64b000000000000000000001";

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
    vi.mocked(isAiConfigured).mockResolvedValue(false);
    const result = await rewriteBulletAction("Did stuff");
    expect(result.error).toContain("AI_GATEWAY_API_KEY");
  });

  it("rejects blank input without calling the model", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    const result = await rewriteBulletAction("   ");
    expect(result).toEqual({ error: "Nothing to rewrite yet." });
    expect(generateText).not.toHaveBeenCalled();
  });

  it("returns the trimmed rewritten text on success", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(generateText).mockResolvedValue({ text: "  Shipped a feature.  " } as never);

    const result = await rewriteBulletAction("did a thing");

    expect(result).toEqual({ data: "Shipped a feature." });
  });

  it("returns a friendly error when the provider call throws", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(generateText).mockRejectedValue(new Error("provider down"));

    const result = await rewriteBulletAction("did a thing");

    expect(result).toEqual({ error: "Couldn't reach the AI provider. Try again in a moment." });
  });
});

describe("critiqueResumeAction", () => {
  it("reports when AI isn't configured", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(false);
    expect((await critiqueResumeAction()).error).toContain("AI_GATEWAY_API_KEY");
  });

  it("reports nothing to critique when there's no active resume", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(getActiveResume).mockResolvedValue(null);

    const result = await critiqueResumeAction();

    expect(result).toEqual({ error: "Nothing to critique yet — fill in your resume first." });
  });

  it("returns the critique object on success", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(getActiveResume).mockResolvedValue({ personalDetails: {} } as never);
    const critique = {
      clarity: { score: 8, feedback: "x" },
      impact: { score: 7, feedback: "x" },
      length: { score: 9, feedback: "x" },
      suggestions: [],
    };
    vi.mocked(generateObject).mockResolvedValue({ object: critique } as never);

    const result = await critiqueResumeAction(RESUME_ID);

    expect(result).toEqual({ data: critique });
  });
});

describe("analyzeJobDescriptionAction", () => {
  it("rejects a blank job description", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    const result = await analyzeJobDescriptionAction("   ");
    expect(result).toEqual({ error: "Paste a job description first." });
  });

  it("requires an active resume", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(getActiveResume).mockResolvedValue(null);

    const result = await analyzeJobDescriptionAction("We need a React expert");

    expect(result).toEqual({ error: "Fill in your resume first." });
  });

  it("returns the keyword gap on success", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(getActiveResume).mockResolvedValue({ personalDetails: {} } as never);
    const gap = { matchedKeywords: ["React"], missingKeywords: ["Kubernetes"] };
    vi.mocked(generateObject).mockResolvedValue({ object: gap } as never);

    const result = await analyzeJobDescriptionAction("We need a React expert", RESUME_ID);

    expect(result).toEqual({ data: gap });
  });
});

describe("generateCoverLetterAction", () => {
  it("rejects a blank job description", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    const result = await generateCoverLetterAction("");
    expect(result).toEqual({ error: "Paste a job description first." });
  });

  it("requires an active resume", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(getActiveResume).mockResolvedValue(null);

    const result = await generateCoverLetterAction("job description");

    expect(result).toEqual({ error: "Fill in your resume first — the draft is built from it." });
  });

  it("threads the tone into the system prompt when given", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(getActiveResume).mockResolvedValue({ personalDetails: {} } as never);
    vi.mocked(generateText).mockResolvedValue({ text: "<p>Dear...</p>" } as never);

    await generateCoverLetterAction("job description", RESUME_ID, "brief");

    const call = vi.mocked(generateText).mock.calls[0][0] as { system: string };
    expect(call.system).toContain("Tone: brief");
  });

  it("returns the trimmed cover letter HTML on success", async () => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(getActiveResume).mockResolvedValue({ personalDetails: {} } as never);
    vi.mocked(generateText).mockResolvedValue({ text: "  <p>Dear...</p>  " } as never);

    const result = await generateCoverLetterAction("job description");

    expect(result).toEqual({ data: "<p>Dear...</p>" });
  });
});

// The 20-calls-per-hour limit bounds how many invocations a caller gets,
// not what each one costs. Unbounded input made each of those 20 worth up
// to a megabyte of prompt — and a new account, which requestLoginLink
// hands out for any address, is a fresh budget.
describe("AI input size limits", () => {
  beforeEach(() => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(getActiveResume).mockResolvedValue({ personalDetails: {} } as never);
    vi.mocked(generateText).mockResolvedValue({ text: "out" } as never);
    vi.mocked(generateObject).mockResolvedValue({ object: {} } as never);
  });

  it("refuses an oversized bullet without calling the model", async () => {
    const result = await rewriteBulletAction("a".repeat(AI_BULLET_MAX_CHARS + 1));

    expect(result.error).toContain("10,000 characters");
    expect(generateText).not.toHaveBeenCalled();
  });

  it("accepts a bullet at exactly the cap", async () => {
    const result = await rewriteBulletAction("a".repeat(AI_BULLET_MAX_CHARS));

    expect(result.error).toBeUndefined();
    expect(generateText).toHaveBeenCalledTimes(1);
  });

  it("refuses an oversized job description in both actions", async () => {
    const tooLong = "a".repeat(AI_JOB_DESCRIPTION_MAX_CHARS + 1);

    expect((await analyzeJobDescriptionAction(tooLong)).error).toContain("20,000 characters");
    expect((await generateCoverLetterAction(tooLong)).error).toContain("20,000 characters");
    expect(generateObject).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
  });

  it("accepts a job description at exactly the cap", async () => {
    const result = await generateCoverLetterAction("a".repeat(AI_JOB_DESCRIPTION_MAX_CHARS));

    expect(result.error).toBeUndefined();
    expect(generateText).toHaveBeenCalledTimes(1);
  });

  // Typed `string` for the UI's benefit; a Server Action is a public
  // endpoint that can be handed anything.
  it("refuses a non-string payload rather than throwing on .trim()", async () => {
    for (const value of [null, undefined, 42, { toString: () => "x" }, ["a"]]) {
      expect((await rewriteBulletAction(value as never)).error).toBeTruthy();
      expect((await analyzeJobDescriptionAction(value as never)).error).toBeTruthy();
    }
    expect(generateText).not.toHaveBeenCalled();
    expect(generateObject).not.toHaveBeenCalled();
  });
});

describe("generateCoverLetterAction tone validation", () => {
  beforeEach(() => {
    vi.mocked(isAiConfigured).mockResolvedValue(true);
    vi.mocked(getActiveResume).mockResolvedValue({ personalDetails: {} } as never);
    vi.mocked(generateText).mockResolvedValue({ text: "out" } as never);
  });

  // TONE_INSTRUCTIONS was indexed with whatever arrived. Never exploitable
  // — a miss yields undefined and a key like "__proto__" an object that
  // stringifies harmlessly — but the prompt should be total.
  it("falls back to the base prompt for an unrecognised tone", async () => {
    await generateCoverLetterAction("job description", RESUME_ID, "__proto__" as never);

    const call = vi.mocked(generateText).mock.calls[0][0] as { system: string };
    expect(call.system).toContain("You write concise, specific cover letters");
    expect(call.system).not.toContain("Tone:");
    expect(call.system).not.toContain("[object Object]");
  });

  it("still applies every real tone", async () => {
    for (const tone of COVER_LETTER_TONES) {
      vi.mocked(generateText).mockClear();
      await generateCoverLetterAction("job description", RESUME_ID, tone);
      const call = vi.mocked(generateText).mock.calls[0][0] as { system: string };
      expect(call.system).toContain("Tone:");
    }
  });
});

// Every argument is parsed before the rate limiter or the database is
// touched: a hostile id is refused with the action's normal "no resume"
// error, and costs the caller nothing.
describe("AI action argument parsing", () => {
  const hostileIds: unknown[] = [{ $ne: null }, "not-an-id", 42, ["a"]];

  it.each(hostileIds)("critiqueResumeAction refuses resumeId %j", async (resumeId) => {
    const result = await critiqueResumeAction(resumeId as string);
    expect(result.error).toBe("Nothing to critique yet — fill in your resume first.");
    expect(consumeRateLimitForCaller).not.toHaveBeenCalled();
    expect(getActiveResume).not.toHaveBeenCalled();
  });

  it.each(hostileIds)("analyzeJobDescriptionAction refuses resumeId %j", async (resumeId) => {
    const result = await analyzeJobDescriptionAction("React", resumeId as string);
    expect(result.error).toBe("Fill in your resume first.");
    expect(consumeRateLimitForCaller).not.toHaveBeenCalled();
    expect(getActiveResume).not.toHaveBeenCalled();
  });

  it.each(hostileIds)("generateCoverLetterAction refuses resumeId %j", async (resumeId) => {
    const result = await generateCoverLetterAction("React", resumeId as string);
    expect(result.error).toBe("Fill in your resume first — the draft is built from it.");
    expect(consumeRateLimitForCaller).not.toHaveBeenCalled();
    expect(getActiveResume).not.toHaveBeenCalled();
  });

  it("refuses an oversized bullet without spending the caller's AI budget", async () => {
    await rewriteBulletAction("x".repeat(AI_BULLET_MAX_CHARS + 1));
    expect(consumeRateLimitForCaller).not.toHaveBeenCalled();
  });

  it("refuses a non string job description without spending the caller's AI budget", async () => {
    const result = await analyzeJobDescriptionAction({ $gt: "" } as never);
    expect(result.error).toBeDefined();
    expect(consumeRateLimitForCaller).not.toHaveBeenCalled();
  });
});
