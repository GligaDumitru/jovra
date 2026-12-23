import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// Spec 0011, AC-2: readAnonId is the one read of the anon draft cookie in
// the resume service, so a signed in skip or a cookie rename lands in one
// place. Every other caller goes through resolveIdentity or readAnonId.

const SOURCE = readFileSync(path.join(__dirname, "service.ts"), "utf8");

function functionBody(name: string): string {
  const start = SOURCE.indexOf(`async function ${name}(`);
  expect(start, `${name} is defined`).toBeGreaterThan(-1);
  return SOURCE.slice(start, SOURCE.indexOf("\n}\n", start));
}

describe("the anon draft cookie in the resume service", () => {
  it("is read only inside readAnonId", () => {
    const reads = SOURCE.split("\n").filter(
      (line) => line.includes("ANON_DRAFT_COOKIE") && !line.trimStart().startsWith("import"),
    );
    expect(reads).toHaveLength(1);
    expect(functionBody("readAnonId")).toContain(reads[0].trim());
  });

  it("is skipped by resolveIdentity for a signed in caller", () => {
    expect(functionBody("resolveIdentity")).toMatch(/userId \? undefined : await readAnonId\(\)/);
  });

  it("has no cookies() call outside readAnonId", () => {
    const calls = SOURCE.split("\n").filter((line) => /\bcookies\(\)/.test(line));
    expect(calls).toHaveLength(1);
    expect(functionBody("readAnonId")).toContain(calls[0].trim());
  });
});
