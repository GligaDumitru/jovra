import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// sanitizeFilter is on for every Mongoose query (src/lib/db.ts), so an
// operator object written in a filter, such as { $gt: new Date() }, is
// turned into a literal match and silently matches nothing unless it is
// wrapped in mongoose.trusted(). The service tests pin every filter that
// exists today; this guard catches the next one, anywhere in src/.

const SRC = path.resolve(__dirname, "..");

// Operator objects here never reach a sanitized Mongoose query.
const EXEMPT = new Set([
  // Index definitions (partialFilterExpression), not queries.
  "models/Resume.ts",
  // Aggregation and native driver filters used by the index script, which
  // talks to db.collection() directly, outside Mongoose's sanitizing.
  "lib/resume/index-plan.ts",
]);

const QUERY_OPERATOR =
  /\{\s*\$(?:eq|ne|gt|gte|lt|lte|in|nin|exists|elemMatch|regex|not|all|size|type)\b/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      return sourceFiles(full);
    }
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

// Blanks out comments, keeping offsets, so an operator in prose never counts.
function withoutComments(source: string) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\/\/[^\n]*/g, (m) => " ".repeat(m.length));
}

// The [start, end) spans of every mongoose.trusted(...) call's arguments.
function trustedSpans(source: string) {
  const spans: [number, number][] = [];
  for (const match of source.matchAll(/mongoose\.trusted\(/g)) {
    const start = match.index + match[0].length;
    let depth = 1;
    let i = start;
    while (i < source.length && depth > 0) {
      if (source[i] === "(") depth++;
      if (source[i] === ")") depth--;
      i++;
    }
    spans.push([start, i]);
  }
  return spans;
}

function unwrappedOperators(source: string) {
  const code = withoutComments(source);
  const spans = trustedSpans(code);
  return [...code.matchAll(QUERY_OPERATOR)]
    .filter(({ index }) => !spans.some(([start, end]) => index >= start && index < end))
    .map(({ index }) => code.slice(0, index).split("\n").length);
}

describe("every query operator in src/ is wrapped in mongoose.trusted()", () => {
  it("finds no unwrapped operator outside the exempt files", () => {
    const offenders = sourceFiles(SRC).flatMap((file) => {
      const relative = path.relative(SRC, file).split(path.sep).join("/");
      if (EXEMPT.has(relative)) {
        return [];
      }
      return unwrappedOperators(readFileSync(file, "utf8")).map((line) => `${relative}:${line}`);
    });
    expect(offenders).toEqual([]);
  });

  // The guard itself, so a broken scanner cannot pass by finding nothing.
  it("flags a bare operator and accepts a wrapped or commented one", () => {
    expect(unwrappedOperators("Model.find({ a: { $ne: null } });")).toEqual([1]);
    expect(unwrappedOperators("Model.find({ a: mongoose.trusted({ $ne: null }) });")).toEqual([]);
    expect(
      unwrappedOperators(
        "Model.find({ a: mongoose.trusted({\n  $elemMatch: { id, b: { $exists: false } },\n}) });",
      ),
    ).toEqual([]);
    expect(unwrappedOperators("// { $ne: null } in prose\nconst x = 1;")).toEqual([]);
  });
});
