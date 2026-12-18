import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

// Spec 0009 AC-10: the connection runs with bufferCommands off, so a model
// query sent before connectToDatabase() resolves fails at once instead of
// waiting in Mongoose's queue. This guard finds such a query before it
// ships: every call on a `SomethingModel` in src/ must come after an
// `await connectToDatabase()` in the same function, inside a callback
// defined after one, or in a helper of the same file whose every caller
// meets the same rule. An exported function has unknown callers, so it
// must connect itself.

const SRC = path.resolve(__dirname, "..");

// Model definitions, not queries.
const EXEMPT_DIRS = ["models/"];

const MODEL = /^[A-Z]\w*Model$/;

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

// The identifier a call chain starts from: `ResumeModel` for
// `ResumeModel.findOne(...)` and `ResumeModel.collection.updateOne(...)`.
function rootIdentifier(node: ts.Expression): ts.Identifier | null {
  let current: ts.Expression = node;
  while (ts.isPropertyAccessExpression(current)) {
    current = current.expression;
  }
  return ts.isIdentifier(current) ? current : null;
}

function enclosingFunction(node: ts.Node): ts.SignatureDeclaration | null {
  let current = node.parent;
  while (current && !ts.isFunctionLike(current)) {
    current = current.parent;
  }
  return current ?? null;
}

function isExported(node: ts.Node) {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
  );
}

// The name a helper is called by, when it is a file local function: a
// non exported `function name()` or `const name = () => ...`.
function localHelperName(fn: ts.SignatureDeclaration): string | null {
  if (ts.isFunctionDeclaration(fn) && fn.name) {
    return isExported(fn) ? null : fn.name.text;
  }
  if (
    (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) &&
    ts.isVariableDeclaration(fn.parent) &&
    ts.isIdentifier(fn.parent.name)
  ) {
    const statement = fn.parent.parent.parent;
    return isExported(statement) ? null : fn.parent.name.text;
  }
  return null;
}

function unconnectedQueries(fileName: string, source: string): number[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const queries: ts.CallExpression[] = [];
  const connects: ts.CallExpression[] = [];
  const callsByName = new Map<string, ts.CallExpression[]>();

  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isIdentifier(callee)) {
        if (callee.text === "connectToDatabase" && ts.isAwaitExpression(node.parent)) {
          connects.push(node);
        }
        callsByName.set(callee.text, [...(callsByName.get(callee.text) ?? []), node]);
      } else if (ts.isPropertyAccessExpression(callee)) {
        const root = rootIdentifier(callee);
        if (root && MODEL.test(root.text)) {
          queries.push(node);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);

  // Whether code at `position` inside `fn` runs after a connect.
  const connectedAt = (
    fn: ts.SignatureDeclaration | null,
    position: number,
    seen: Set<ts.Node>,
  ): boolean => {
    if (!fn || seen.has(fn)) {
      return false;
    }
    seen.add(fn);
    const own = connects.some(
      (call) => enclosingFunction(call) === fn && call.getStart(file) < position,
    );
    if (own) {
      return true;
    }
    // A callback or inner helper defined after its outer function connected.
    const outer = enclosingFunction(fn);
    if (outer && connectedAt(outer, fn.getStart(file), new Set(seen))) {
      return true;
    }
    const name = localHelperName(fn);
    const callers = name ? (callsByName.get(name) ?? []) : [];
    return (
      callers.length > 0 &&
      callers.every((call) =>
        connectedAt(enclosingFunction(call), call.getStart(file), new Set(seen)),
      )
    );
  };

  return queries
    .filter((query) => !connectedAt(enclosingFunction(query), query.getStart(file), new Set()))
    .map((query) => file.getLineAndCharacterOfPosition(query.getStart(file)).line + 1);
}

describe("every model query in src/ runs after connectToDatabase()", () => {
  it("finds no query that could run before the connection is open", () => {
    const offenders = sourceFiles(SRC).flatMap((file) => {
      const relative = path.relative(SRC, file).split(path.sep).join("/");
      if (EXEMPT_DIRS.some((dir) => relative.startsWith(dir))) {
        return [];
      }
      return unconnectedQueries(relative, readFileSync(file, "utf8")).map(
        (line) => `${relative}:${line}`,
      );
    });
    expect(offenders).toEqual([]);
  });

  // The guard itself, so a broken scanner cannot pass by finding nothing.
  it("flags a query with no connect, or one before it", () => {
    expect(
      unconnectedQueries("a.ts", "export async function f() { return UserModel.findOne({}); }"),
    ).toEqual([1]);
    expect(
      unconnectedQueries(
        "a.ts",
        "export async function f() {\n  await UserModel.findOne({});\n  await connectToDatabase();\n}",
      ),
    ).toEqual([2]);
    // Not awaited: the query may start before the connection is open.
    expect(
      unconnectedQueries(
        "a.ts",
        "export async function f() { connectToDatabase(); return UserModel.findOne({}); }",
      ),
    ).toEqual([1]);
  });

  it("flags an exported helper and a local one with an unconnected caller", () => {
    expect(
      unconnectedQueries("a.ts", "export async function helper() { return UserModel.find(); }"),
    ).toEqual([1]);
    expect(
      unconnectedQueries(
        "a.ts",
        [
          "async function helper() { return UserModel.find(); }",
          "export async function a() { await connectToDatabase(); return helper(); }",
          "export async function b() { return helper(); }",
        ].join("\n"),
      ),
    ).toEqual([1]);
  });

  it("accepts a query after a connect, in a later callback, or in a safe local helper", () => {
    expect(
      unconnectedQueries(
        "a.ts",
        "export async function f() { await connectToDatabase(); return UserModel.findOne({}); }",
      ),
    ).toEqual([]);
    expect(
      unconnectedQueries(
        "a.ts",
        "export async function f(ids) { await connectToDatabase(); return Promise.all(ids.map((id) => UserModel.findById(id))); }",
      ),
    ).toEqual([]);
    expect(
      unconnectedQueries(
        "a.ts",
        [
          "const helper = async () => ResumeModel.collection.updateOne({}, {});",
          "export async function a() { await connectToDatabase(); return helper(); }",
        ].join("\n"),
      ),
    ).toEqual([]);
  });
});
