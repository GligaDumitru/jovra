import { APICallError, RetryError } from "ai";
import { describe, expect, it } from "vitest";

import { classifyAiError } from "@/lib/ai/errors";

// Spec 0007, AC-3 and AC-4.
describe("classifyAiError", () => {
  it("reads a TimeoutError DOMException as a timeout", () => {
    expect(classifyAiError(new DOMException("timed out", "TimeoutError"))).toEqual({
      reason: "timeout",
      error: "TimeoutError",
    });
  });

  it("reads an AbortError as a timeout", () => {
    expect(classifyAiError(new DOMException("aborted", "AbortError"))).toEqual({
      reason: "timeout",
      error: "AbortError",
    });
  });

  it("keeps the status of a provider error, and nothing it quotes", () => {
    const error = new APICallError({
      message: "bad request for ada@example.com",
      url: "https://gateway.example",
      requestBodyValues: { prompt: "ada@example.com" },
      statusCode: 429,
    });

    const classified = classifyAiError(error);

    expect(classified).toEqual({ reason: "error", error: "AI_APICallError", status: 429 });
    expect(JSON.stringify(classified)).not.toContain("ada@");
  });

  it("names a plain error and adds no status", () => {
    expect(classifyAiError(new Error("boom"))).toEqual({ reason: "error", error: "Error" });
  });

  it("handles a thrown value that is not an Error", () => {
    expect(classifyAiError("nope")).toEqual({ reason: "error", error: "string" });
  });

  // With maxRetries: 0 the SDK throws the provider error itself, so its
  // status is on the thrown value. A RetryError would hide it.
  it("finds no status on a RetryError, which is why retries stay off", () => {
    const retry = new RetryError({
      message: "failed after retries",
      reason: "maxRetriesExceeded",
      errors: [new Error("x")],
    });
    expect(classifyAiError(retry)).toEqual({ reason: "error", error: "AI_RetryError" });
  });
});
