// Every bound on a model call, in one place (spec 0007, AC-4). Each one
// turns "a caller can spend money" into "a caller can spend at most this
// much per charged request".

// One charge buys at most one paid call. The SDK retries twice by default,
// which tripled the worst case cost of a failing request.
export const AI_MAX_RETRIES = 0;

// The builder tools answer in seconds; a call still running after this is
// stuck, and the user is better served by an error they can retry.
export const AI_TIMEOUT_MS = 30_000;

// Import reads a whole document (a PDF attachment, or the text of a DOCX)
// and writes up to 16,000 tokens back, so it gets twice as long.
export const AI_IMPORT_TIMEOUT_MS = 60_000;

// Output caps per builder tool, each well above what a good answer needs:
// a bullet is one line, a critique three short notes and five tips, a
// keyword list forty short terms, a cover letter three or four paragraphs.
export const AI_MAX_OUTPUT_TOKENS = {
  rewrite: 500,
  critique: 1_500,
  keywordGap: 800,
  coverLetter: 2_000,
} as const;

// Gemini 2.5 Flash counts its "thinking" tokens toward maxOutputTokens,
// which could cut a structured answer short. These tasks are short enough
// to need none, and skipping it is cheaper and faster. Keyed `google`,
// the real provider, not `gateway`: the AI Gateway forwards options under
// the provider's own name (its docs, "Provider-Specific Options").
export const AI_NO_THINKING = { google: { thinkingConfig: { thinkingBudget: 0 } } } as const;

// The rewritten bullet is one line of plain text. The input cap is
// AI_BULLET_MAX_CHARS (10,000); a rewrite longer than 2,000 is not a bullet.
export const AI_BULLET_OUTPUT_MAX_CHARS = 2_000;
