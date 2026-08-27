import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Both are already on Next's default server-external-packages list, but
  // that didn't take effect under Turbopack in production (confirmed via a
  // real deploy: @sparticuz/chromium's bin/ directory got relocated by the
  // bundler, breaking its internal path resolution) — declaring them
  // explicitly here fixes it regardless of that gap.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
};

export default nextConfig;
