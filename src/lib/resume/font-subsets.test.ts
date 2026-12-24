import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Spec 0013, AC-11: every next/font declaration also loads the latin-ext
// subset, so Romanian ș ț ă î â (and accented letters beyond Latin-1) render
// in the chosen font instead of a fallback, on screen and in the PDF.
const ROOT = join(__dirname, "..", "..", "..");
const FILES = ["src/app/layout.tsx", "src/lib/resume/fonts.ts"];

describe("font subsets", () => {
  it.each(FILES)("%s loads latin-ext with every font", (file) => {
    const source = readFileSync(join(ROOT, file), "utf8");
    const subsets = [...source.matchAll(/subsets:\s*(\[[^\]]*\])/g)].map((match) => match[1]);
    expect(subsets.length).toBeGreaterThan(0);
    for (const list of subsets) {
      expect(list).toContain('"latin-ext"');
    }
  });
});
