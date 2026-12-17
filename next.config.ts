import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin();

// The app shipped with no security response headers at all. These are
// the ones that cost nothing and close real gaps:
//
// The CSP is the one that matters. It cannot be nonce-strict here —
// Next's inline bootstrap and the preview's generated <style> blocks both
// need 'unsafe-inline', and a nonce would force every statically
// prerendered page to render dynamically, which is the whole point of the
// cacheComponents setup above. What it does buy is an origin allowlist:
// stored HTML is rendered raw through dangerouslySetInnerHTML, so if a
// sanitization gap ever appeared, the injected markup still could not
// reach an attacker's host to load a script, post data, or beacon out.
// `script-src 'unsafe-inline'` is an accepted risk, with its reason and
// the trigger to revisit it, in docs/specs/0004-harden-user-html (Accepted
// risks). The script wall is the sanitizer, run on save and again on
// every server read.
//
// frame-ancestors is what prevents a third-party page from framing the
// builder and clickjacking a real user's session; X-Frame-Options says
// the same thing for anything that predates CSP level 2.
const BLOB_HOST = "https://*.public.blob.vercel-storage.com";

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  // Sign-in and every save post back to this origin and nowhere else.
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  // Resume photos come from Vercel Blob; data:/blob: cover inlined and
  // locally generated images (the photo cropper).
  `img-src 'self' data: blob: ${BLOB_HOST}`,
  "font-src 'self' data:",
  `connect-src 'self' ${BLOB_HOST}`,
  "upgrade-insecure-requests",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  // No `preload`: this is a subdomain, which cannot go on the browser
  // preload list from its own header (spec 0008, AC-7).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // Keeps the magic-link token in /api/auth/login-link?token=... out of
  // the Referer sent to any third party the landing page touches.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  // Served from this origin only; no reason for a browser to let another
  // site read a response cross-origin.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // No other site embeds this app's images or files, so no other site may
  // load them (spec 0008, AC-7). A future email image or embed widget
  // would need its own exception.
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // These pages carry a live single-use token in their query string
      // until the client strips it. Site-wide the
      // policy is strict-origin-when-cross-origin, which still sends the
      // *full* URL as the Referer of same-origin subresource requests —
      // enough to land a working token in an access log. These routes
      // send no Referer at all. It cannot un-send the token on the
      // initial document request; that is what single use and
      // a short expiry are for.
      // The last two carry no token but an email address, and the finish page
      // a name as well.
      ...[
        "/login-link",
        "/reset-password",
        "/verify-email",
        "/link-account",
        "/builder/new/finish",
      ].map((source) => ({
        source,
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      })),
    ];
  },
  // Enables Partial Prerendering: static shells (marketing/auth pages, and
  // the shared site-header chrome) ship instantly from the CDN, while
  // session/cookie/param-dependent slices stream in behind Suspense. See
  // the per-page Suspense splits (builder, account, login, reset-password,
  // r/[shareId]) this required.
  cacheComponents: true,
  experimental: {
    serverActions: {
      // Next's hidden default is 1MB, which used to be the real upload cap
      // whatever the actions said. Files are capped at UPLOAD_MAX_BYTES
      // (4,000,000, src/lib/validations/upload.ts); "4mb" is 4 MiB, which
      // leaves room for the multipart overhead and the email field. It
      // applies to every Server Action. Spec 0005, AC-1.
      bodySizeLimit: "4mb",
    },
  },
  // Both are already on Next's default server-external-packages list, but
  // that didn't take effect under Turbopack in production (confirmed via a
  // real deploy: @sparticuz/chromium's bin/ directory got relocated by the
  // bundler, breaking its internal path resolution) — declaring them
  // explicitly here fixes it regardless of that gap.
  // "sharp" is already on Next's own default server-external-packages list
  // (confirmed in node_modules/next/dist/lib/server-external-packages.jsonc)
  // — declared here anyway, for the same reason @sparticuz/chromium and
  // puppeteer-core are: this project has twice found that default list
  // didn't reliably take effect under Turbopack in a real production
  // deploy (both prior incidents involved a native-binary dependency
  // silently mis-bundled, only reproducible post-deploy, never locally).
  // Explicit here costs nothing and rules that failure mode out up front.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core", "sharp"],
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

export default withNextIntl(nextConfig);
