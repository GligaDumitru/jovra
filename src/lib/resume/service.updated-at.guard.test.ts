import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

// Spec 0009, key invariant: every write that changes what a shared page
// shows bumps the resume's updatedAt, because the share page cache is keyed
// by it (AC-7). Mongoose timestamps do that for every ResumeModel write by
// default. This guard fails on the two ways around it:
// - `timestamps: false` on a write that does not set updatedAt itself
//   (the one round trip autosave turns timestamps off and sets it, AC-5);
// - a write through the raw collection, which skips Mongoose timestamps.
// It scans src/ and scripts/.

const ROOT = path.resolve(__dirname, "../../..");
const DIRS = ["src", "scripts"];

// `timestamps: false` that may leave updatedAt alone, and why.
const EXEMPT = new Map([
  // Not a resume.
  ["src/models/ExportLease.ts", "export lease schema option"],
  // The stored HTML cleanup keeps updatedAt (and the anon draft clock) on
  // purpose. It cannot change a shared page: the share loader runs the same
  // cleaning on every read, so the cached value was already clean.
  ["src/lib/resume/stored-html-plan.ts", "stored HTML cleanup"],
]);

const WRITES = new Set([
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "findByIdAndUpdate",
  "replaceOne",
  "findOneAndReplace",
  "bulkWrite",
  "insertOne",
  "insertMany",
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      return sourceFiles(full);
    }
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts")
      ? [full]
      : [];
  });
}

function calleeParts(call: ts.CallExpression) {
  const parts: string[] = [];
  let current: ts.Expression = call.expression;
  while (ts.isPropertyAccessExpression(current)) {
    parts.unshift(current.name.text);
    current = current.expression;
  }
  if (ts.isIdentifier(current)) {
    parts.unshift(current.text);
  }
  return parts;
}

function setsUpdatedAt(node: ts.Node | undefined, file: ts.SourceFile) {
  return Boolean(node && /\bupdatedAt\b/.test(node.getText(file)));
}

function findings(fileName: string, source: string) {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const found: { line: number; kind: "timestamps" | "raw" }[] = [];
  const rawResumeCollections = new Set<string>();
  const at = (node: ts.Node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;

  const visit = (node: ts.Node) => {
    // `const resumes = db.collection("resumes")`
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      /\.collection\(\s*["']resumes["']\s*\)/.test(node.initializer.getText(file))
    ) {
      rawResumeCollections.add(node.name.text);
    }

    if (ts.isCallExpression(node)) {
      const parts = calleeParts(node);
      const method = parts.at(-1) ?? "";
      const viaModelCollection = parts[0] === "ResumeModel" && parts[1] === "collection";
      const viaRawCollection =
        rawResumeCollections.has(parts[0]) ||
        /\.collection\(\s*["']resumes["']\s*\)\./.test(node.expression.getText(file));
      if (WRITES.has(method) && (viaModelCollection || viaRawCollection)) {
        found.push({ line: at(node), kind: "raw" });
      }
    }

    if (
      ts.isPropertyAssignment(node) &&
      node.name.getText(file) === "timestamps" &&
      node.initializer.kind === ts.SyntaxKind.FalseKeyword
    ) {
      let call: ts.Node | undefined = node.parent;
      while (call && !ts.isCallExpression(call)) {
        call = call.parent;
      }
      const ok =
        call &&
        ts.isCallExpression(call) &&
        calleeParts(call)[0] === "ResumeModel" &&
        WRITES.has(calleeParts(call).at(-1) ?? "") &&
        setsUpdatedAt(call.arguments[1], file);
      if (!ok) {
        found.push({ line: at(node), kind: "timestamps" });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe("every resume write bumps updatedAt (the share cache key)", () => {
  it("finds no write that skips it outside the exempt files", () => {
    const offenders = DIRS.flatMap((dir) => sourceFiles(path.join(ROOT, dir))).flatMap((file) => {
      const relative = path.relative(ROOT, file).split(path.sep).join("/");
      return findings(relative, readFileSync(file, "utf8"))
        .filter(({ kind }) => !(kind === "timestamps" && EXEMPT.has(relative)))
        .map(({ line, kind }) => `${relative}:${line} (${kind})`);
    });
    expect(offenders).toEqual([]);
  });

  // The guard itself, so a broken scanner cannot pass by finding nothing.
  it("flags timestamps off without updatedAt, and accepts it with updatedAt", () => {
    expect(
      findings(
        "a.ts",
        "ResumeModel.updateOne({ _id }, { $set: { name } }, { timestamps: false });",
      ),
    ).toEqual([{ line: 1, kind: "timestamps" }]);
    expect(findings("a.ts", "const options = { timestamps: false };")).toEqual([
      { line: 1, kind: "timestamps" },
    ]);
    expect(
      findings(
        "a.ts",
        "ResumeModel.findOneAndUpdate(f, { $set: { ...input, updatedAt: now } }, { new: false, timestamps: false });",
      ),
    ).toEqual([]);
  });

  it("flags a write through the raw collection, not a read", () => {
    expect(findings("a.ts", "ResumeModel.collection.updateOne({}, {});")).toEqual([
      { line: 1, kind: "raw" },
    ]);
    expect(
      findings(
        "a.ts",
        'const resumes = db.collection("resumes");\nawait resumes.updateMany({}, {});',
      ),
    ).toEqual([{ line: 2, kind: "raw" }]);
    expect(
      findings("a.ts", 'const resumes = db.collection("resumes");\nawait resumes.distinct("x");'),
    ).toEqual([]);
    expect(findings("a.ts", 'db.collection("resumes").bulkWrite([]);')).toEqual([
      { line: 1, kind: "raw" },
    ]);
  });
});
