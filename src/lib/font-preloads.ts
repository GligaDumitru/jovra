import { readFileSync } from "node:fs";
import { join } from "node:path";

// next/font builds a correct record of which font files each route needs
// (.next/server/next-font-manifest.json) but Next 16.4.5 never turns it
// into <link rel="preload"> tags. Verified on this app at 16.4.5: zero
// as="font" links in the response on every route, with the Turbopack
// builder and with --webpack, with cacheComponents on and off. Without
// them the woff2 files are only discovered once the stylesheet has
// downloaded and parsed, which is what makes font-display: swap show up as
// a visible flash instead of an imperceptible one.
//
// So emit them from the same manifest. If a Next upgrade starts emitting
// these itself, delete this file — duplicate preloads cost a second
// request each, they are not harmless.
type FontManifest = { app?: Record<string, string[]> };

// Read once at import, never during render: a synchronous read at module
// scope is not request IO, so it cannot make a route dynamic under
// cacheComponents.
function readManifest(): FontManifest | null {
  try {
    return JSON.parse(
      readFileSync(join(process.cwd(), ".next", "server", "next-font-manifest.json"), "utf8"),
    ) as FontManifest;
  } catch {
    // Missing manifest means no preloads, which is exactly today's
    // behaviour — never a build or request failure. Prerendered routes
    // still get their tags baked in at build time, where the file always
    // exists; only a route rendered at request time from a deployment that
    // did not trace the file would fall back to this.
    return null;
  }
}

// The two builders key the manifest differently: webpack lists layouts and
// pages separately by absolute path, so the root layout's own entry is the
// answer. Turbopack lists pages only, folding each layout's fonts into
// every page beneath it, so what the root layout contributes is whatever
// every page has in common.
export function getAppChromeFontFiles(manifest: FontManifest | null): string[] {
  const entries = Object.entries(manifest?.app ?? {});
  if (entries.length === 0) {
    return [];
  }

  const layoutFiles = entries
    .filter(([key]) => key.endsWith("/layout"))
    .flatMap(([, files]) => files);
  if (layoutFiles.length > 0) {
    return [...new Set(layoutFiles)].sort();
  }

  const [first, ...rest] = entries.map(([, files]) => new Set(files));
  const shared = [...first].filter((file) => rest.every((other) => other.has(file)));
  return shared.sort();
}

export const appChromeFontPreloads = getAppChromeFontFiles(readManifest()).map(
  (file) => `/_next/${file}`,
);
