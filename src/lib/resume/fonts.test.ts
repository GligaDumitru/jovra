import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "--font-resume-inter" }),
  Lora: () => ({ variable: "--font-resume-lora" }),
  Lato: () => ({ variable: "--font-resume-lato" }),
}));

import { FONT_FAMILY_CSS, FONT_LABELS, latoFont } from "@/lib/resume/fonts";
import { FONT_IDS } from "@/lib/validations/resume";

describe("FONT_FAMILY_CSS / FONT_LABELS", () => {
  it("has a CSS value and a label for every font id", () => {
    for (const id of FONT_IDS) {
      expect(FONT_FAMILY_CSS[id]).toBeTruthy();
      expect(FONT_LABELS[id]).toBeTruthy();
    }
  });

  it("system fonts don't reference a next/font CSS variable", () => {
    expect(FONT_FAMILY_CSS["system-sans"]).not.toContain("var(");
    expect(FONT_FAMILY_CSS["system-serif"]).not.toContain("var(");
  });

  it("inter/lora reference their next/font CSS variables", () => {
    expect(FONT_FAMILY_CSS.inter).toContain("--font-resume-inter");
    expect(FONT_FAMILY_CSS.lora).toContain("--font-resume-lora");
  });

  // Lato is Milan's own baked-in default (see template-styles.ts), not a
  // user-selectable FontId — it deliberately has no FONT_FAMILY_CSS/
  // FONT_LABELS entry, just the self-hosted font object itself.
  it("latoFont is self-hosted via next/font, independent of the selectable FontId set", () => {
    expect(latoFont.variable).toBe("--font-resume-lato");
    expect(FONT_IDS).not.toContain("lato");
  });
});
