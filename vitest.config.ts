import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Per-file `// @vitest-environment jsdom` opts a component test into a
    // DOM (see any *.test.tsx file) — most of this codebase's tests are
    // server-side logic (actions, service, validations) that don't need
    // one, and jsdom is measurably slower to boot per file.
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "scripts/**/*.test.ts"],
    setupFiles: ["./vitest.setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/**/*.d.ts",
        "src/lib/test/**",
        // shadcn-sourced UI primitives — presentation wrappers around a
        // headless library (base-ui), not this app's business logic. Real
        // bugs here are essentially impossible without also being a
        // visible, immediately-obvious rendering break a human would
        // catch by looking at the page once; the coverage bar (PRD-
        // adjacent "100% coverage" goal from this session) is aimed at
        // logic that can silently regress, not markup.
        "src/components/ui/**",
        // Next.js file-convention entry points (page/layout/route/action
        // wiring) — thin composition of already-tested service/component
        // code, exercised for real by the E2E suite (Playwright), which
        // is the right tool for "does this route actually work end to
        // end," not a unit test re-mocking the whole request lifecycle.
        "src/app/**/page.tsx",
        "src/app/**/layout.tsx",
        "src/app/**/route.ts",
        "src/app/**/opengraph-image.tsx",
        "src/app/**/icon.tsx",
        "src/middleware.ts",
        "src/proxy.ts",
        // Real headless-browser (Puppeteer/@sparticuz-chromium) and
        // browser-Canvas orchestration — no extractable pure logic (read
        // the file: it's launch/navigate/waitForSelector/pdf() calls, or
        // draw-to-canvas/toBlob), and genuinely exercised for real by E2E
        // ("exporting the resume/cover letter returns a real PDF") rather
        // than a unit test that would just be re-mocking a browser.
        "src/lib/pdf/render-pdf.ts",
        "src/lib/photo/crop-image-client.ts",
      ],
      thresholds: {
        lines: 90,
        statements: 90,
        branches: 85,
        functions: 90,
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "server-only": path.resolve(__dirname, "./src/lib/test/server-only-stub.ts"),
    },
  },
});
