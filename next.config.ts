import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Both are already on Next's default server-external-packages list, but
  // that didn't take effect under Turbopack in production (confirmed via a
  // real deploy: @sparticuz/chromium's bin/ directory got relocated by the
  // bundler, breaking its internal path resolution) — declaring them
  // explicitly here fixes it regardless of that gap.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  // Even externalized, Vercel's output file tracing didn't pick up
  // @sparticuz/chromium's binary directory automatically (confirmed via a
  // real deploy — the bin/ directory was simply missing from the deployed
  // function). Both the pnpm store's real path and the symlinked
  // node_modules path are included since it's unclear which one tracing
  // actually needs without another deploy to test.
  outputFileTracingIncludes: {
    "/api/resumes/export": [
      "node_modules/@sparticuz/chromium/**/*",
      "node_modules/.pnpm/@sparticuz+chromium@*/node_modules/@sparticuz/chromium/**/*",
    ],
    "/api/resumes/export-cover-letter": [
      "node_modules/@sparticuz/chromium/**/*",
      "node_modules/.pnpm/@sparticuz+chromium@*/node_modules/@sparticuz/chromium/**/*",
    ],
  },
};

export default nextConfig;
