import { z } from "zod";

export const resumeCritiqueSchema = z.object({
  clarity: z.object({ score: z.number().min(1).max(10), feedback: z.string() }),
  impact: z.object({ score: z.number().min(1).max(10), feedback: z.string() }),
  length: z.object({ score: z.number().min(1).max(10), feedback: z.string() }),
  suggestions: z.array(z.string()).max(5),
});

export type ResumeCritique = z.infer<typeof resumeCritiqueSchema>;

export const keywordGapSchema = z.object({
  matchedKeywords: z.array(z.string()).max(20),
  missingKeywords: z.array(z.string()).max(20),
});

export type KeywordGap = z.infer<typeof keywordGapSchema>;
