import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

// No route handler in this app takes a write method except Auth.js (spec
// 0008, AC-2). The one that did, PATCH /api/users/me, answered bad JSON
// with a 500 and took cross site calls (H-4, H-5), and nothing called it.
// Mutations are Server Actions, which get Next's own Origin check. This
// walks every route file (.ts, .tsx, .js, .jsx, .mjs) under src/app/api, so a new write route has to be
// added here on purpose, with its guards in place.

const API = join(process.cwd(), "src", "app", "api");

// Route folder (relative to src/app/api) and the reason it may write.
const WRITE_ROUTE_ALLOWLIST: Record<string, string> = {
  // Auth.js runs its own CSRF token check on every POST.
  "auth/[...nextauth]": "Auth.js checks its own CSRF token",
};

const WRITE_METHOD = "(?:POST|PUT|PATCH|DELETE)";

// `export function POST`, `export async function PATCH`, and a const
// export that names one: `export const POST = ...` or the destructured
// re-export Auth.js uses, `export const { GET, POST } = handlers`.
const WRITE_EXPORT_PATTERNS = [
  new RegExp(`export\\s+(?:async\\s+)?function\\s+${WRITE_METHOD}\\b`),
  new RegExp(`export\\s+const\\s+${WRITE_METHOD}\\b`),
  new RegExp(`export\\s+const\\s*\\{[^}]*\\b${WRITE_METHOD}\\b[^}]*\\}`),
  new RegExp(`export\\s*\\{[^}]*\\b${WRITE_METHOD}\\b[^}]*\\}`),
];

// `export * from "./handlers"` hides which methods it re-exports, so the
// guard counts it as a writer: name the exports instead.
const STAR_REEXPORT = /export\s*\*\s*from\b/;

const ROUTE_FILE = /^route\.(?:ts|tsx|js|jsx|mjs)$/;

function exportsWriteMethod(source: string): boolean {
  return (
    STAR_REEXPORT.test(source) || WRITE_EXPORT_PATTERNS.some((pattern) => pattern.test(source))
  );
}

function routeFiles(dir: string = API): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      return routeFiles(full);
    }
    return ROUTE_FILE.test(entry.name) ? [full] : [];
  });
}

function routeFolder(file: string) {
  return relative(API, file).split(sep).slice(0, -1).join("/");
}

const FAILURE = [
  "A route handler under src/app/api exports a write method (POST, PUT, PATCH or DELETE).",
  "Prefer a Server Action. If it has to be a route, it needs:",
  "  1. a try/catch around request.json() that answers 400 on bad JSON;",
  "  2. the isCrossSiteRequest check from src/lib/pdf/export-guard.ts, answering 403;",
  "then add its folder to WRITE_ROUTE_ALLOWLIST in this file with a one line reason.",
].join("\n");

describe("write route guard (spec 0008, AC-2)", () => {
  it("finds no write method outside the allowlist", () => {
    const writers = routeFiles()
      .filter((file) => exportsWriteMethod(readFileSync(file, "utf8")))
      .map(routeFolder)
      .filter((folder) => !(folder in WRITE_ROUTE_ALLOWLIST));

    expect(writers, FAILURE).toEqual([]);
  });

  it("still sees the Auth.js route as a writer, so its allowlist entry is earned", () => {
    const source = readFileSync(join(API, "auth", "[...nextauth]", "route.ts"), "utf8");
    expect(exportsWriteMethod(source)).toBe(true);
  });

  it("keeps no allowlist entry for a route that no longer exists", () => {
    const folders = new Set(routeFiles().map(routeFolder));
    for (const folder of Object.keys(WRITE_ROUTE_ALLOWLIST)) {
      expect(folders.has(folder), folder).toBe(true);
    }
  });
});

describe("the guard's route file match", () => {
  it.each(["route.ts", "route.tsx", "route.js", "route.jsx", "route.mjs"])("scans %s", (name) => {
    expect(ROUTE_FILE.test(name)).toBe(true);
  });

  it.each(["route.test.ts", "routes.ts", "page.tsx", "route.d.ts"])("skips %s", (name) => {
    expect(ROUTE_FILE.test(name)).toBe(false);
  });
});

describe("the guard's own export detection", () => {
  it.each([
    "export async function POST(request: Request) {",
    "export function PATCH() {",
    "export const DELETE = handler;",
    "export const { GET, POST } = handlers;",
    "export const {\n  GET,\n  PUT,\n} = handlers;",
    "export { handler as POST };",
    'export * from "./handlers";',
  ])("flags %j", (source) => {
    expect(exportsWriteMethod(source)).toBe(true);
  });

  it.each([
    "export async function GET(request: Request) {",
    "export const maxDuration = 60;",
    "export const { GET } = handlers;",
    "// a POST would need a CSRF check",
    "const POSTAL_CODE = 1;",
  ])("does not flag %j", (source) => {
    expect(exportsWriteMethod(source)).toBe(false);
  });
});
