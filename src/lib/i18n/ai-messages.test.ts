import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(
    async () => (key: string, values?: { max: string }) => `${key}[${values?.max ?? ""}]`,
  ),
  getLocale: vi.fn(async () => "fr"),
}));

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import fr from "../../../messages/fr.json";
import ro from "../../../messages/ro.json";

import { type AiMessageKey, getAiMessages } from "@/lib/i18n/ai-messages";

const KEYS: AiMessageKey[] = [
  "signIn",
  "tooManyRequests",
  "notConfigured",
  "failed",
  "timeout",
  "bulletTooLong",
  "jobDescriptionTooLong",
  "nothingToRewrite",
  "pasteJobDescription",
  "noResumeCritique",
  "noResumeKeywords",
  "noResumeCoverLetter",
];

// Spec 0007, AC-12.
describe("AI messages", () => {
  it("fills each {max} with its own limit, formatted for the locale", async () => {
    const t = await getAiMessages();
    // fr groups thousands with a narrow no-break space.
    expect(t("bulletTooLong")).toBe(`bulletTooLong[${new Intl.NumberFormat("fr").format(10_000)}]`);
    expect(t("jobDescriptionTooLong")).toBe(
      `jobDescriptionTooLong[${new Intl.NumberFormat("fr").format(20_000)}]`,
    );
    expect(t("failed")).toBe("failed[]");
  });

  it.each([
    ["en", en],
    ["es", es],
    ["fr", fr],
    ["ro", ro],
  ])("%s has every key, and no message names a setting or a doc", (_, catalog) => {
    const ai = (catalog as { Ai: Record<string, string> }).Ai;
    expect(Object.keys(ai).sort()).toEqual([...KEYS].sort());
    for (const value of Object.values(ai)) {
      expect(value).not.toMatch(/AI_GATEWAY|docs\/|\.md\b/);
    }
    expect(ai.bulletTooLong).toContain("{max}");
    expect(ai.jobDescriptionTooLong).toContain("{max}");
  });
});
