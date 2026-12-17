import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

// Every link and print page is built from appUrl() (spec 0008, AC-4), so a
// preview names itself instead of production. A new `env.APP_URL` read
// would quietly bring the old bug back on previews only, where nobody
// looks, so this walks the whole source tree for one.
//
// env.ts defines the value (and its EMAIL_TRANSPORT guard reads it there),
// app-url.ts is the one reader, and tests mock env with APP_URL. A comment
// that says APP_URL without `env.` does not match.

const SRC = join(process.cwd(), "src");

const ALLOWED = new Set(["lib/env.ts", "lib/app-url.ts"]);

function sourceFiles(dir: string = SRC): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(full);
    }
    if (!/\.(ts|tsx)$/.test(entry.name) || /\.test\./.test(entry.name)) {
      return [];
    }
    return [full];
  });
}

function repoPath(absolute: string) {
  return relative(SRC, absolute).split(sep).join("/");
}

const APP_URL_READ = /env\.APP_URL/;

describe("APP_URL is read only through appUrl()", () => {
  it("finds no env.APP_URL outside env.ts and app-url.ts", () => {
    const offenders = sourceFiles()
      .filter((file) => !ALLOWED.has(repoPath(file)))
      .flatMap((file) =>
        readFileSync(file, "utf8")
          .split("\n")
          .map((line, index) => ({ line, at: `src/${repoPath(file)}:${index + 1}` }))
          .filter(({ line }) => APP_URL_READ.test(line))
          .map(({ at, line }) => `${at} ${line.trim()}`),
      );

    expect(
      offenders,
      "Build the URL from appUrl() in src/lib/app-url.ts, so a preview names itself (spec 0008, AC-4).",
    ).toEqual([]);
  });

  it("still sees the one allowed reader, so the scan is looking at real files", () => {
    expect(readFileSync(join(SRC, "lib/app-url.ts"), "utf8")).toMatch(APP_URL_READ);
  });
});
