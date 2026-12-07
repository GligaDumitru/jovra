import { describe, expect, it } from "vitest";

import { getAppChromeFontFiles } from "@/lib/font-preloads";

// The two builders shape next-font-manifest.json differently; both were
// read off real builds of this app on Next 16.4.5.
describe("getAppChromeFontFiles", () => {
  it("takes the root layout's own entry when the builder emits one (webpack)", () => {
    expect(
      getAppChromeFontFiles({
        app: {
          "/abs/src/app/layout": ["static/media/manrope.woff2", "static/media/mono.woff2"],
          "/abs/src/app/print/resume/page": ["static/media/lora.woff2"],
        },
      }),
    ).toEqual(["static/media/manrope.woff2", "static/media/mono.woff2"]);
  });

  it("falls back to what every page shares when only pages are keyed (Turbopack)", () => {
    expect(
      getAppChromeFontFiles({
        app: {
          "[project]/src/app/page": ["static/media/manrope.woff2", "static/media/mono.woff2"],
          "[project]/src/app/print/resume/page": [
            "static/media/manrope.woff2",
            "static/media/mono.woff2",
            "static/media/lora.woff2",
          ],
        },
      }),
    ).toEqual(["static/media/manrope.woff2", "static/media/mono.woff2"]);
  });

  it("returns nothing rather than throwing when the manifest is missing or empty", () => {
    expect(getAppChromeFontFiles(null)).toEqual([]);
    expect(getAppChromeFontFiles({})).toEqual([]);
    expect(getAppChromeFontFiles({ app: {} })).toEqual([]);
  });
});
