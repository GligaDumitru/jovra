import { APICallError } from "ai";

export type ClassifiedAiError = {
  reason: "timeout" | "error";
  error: string;
  status?: number;
};

// Sorts a thrown model call error into what the log line and the user
// message need (spec 0007, AC-4). Only the error's name and the provider's
// numeric status leave here: the message, and an APICallError's request
// body, can quote the prompt (resume text, contact details, PDF bytes).
export function classifyAiError(error: unknown): ClassifiedAiError {
  const name = error instanceof Error ? error.name : typeof error;
  if (name === "TimeoutError" || name === "AbortError") {
    return { reason: "timeout", error: name };
  }
  const status =
    APICallError.isInstance(error) && typeof error.statusCode === "number"
      ? error.statusCode
      : undefined;
  return status === undefined
    ? { reason: "error", error: name }
    : { reason: "error", error: name, status };
}
