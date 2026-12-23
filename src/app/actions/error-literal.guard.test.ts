import { readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

// Spec 0011, AC-10. Every error these actions return is catalog text in the
// caller's language (AC-9). A hardcoded message would show English to
// everyone again, so this parses both files and fails on an `error`
// property whose value is a string, a template, or a conditional with one
// as a branch. Calls (`await t(...)`), identifiers and type annotations
// (`error?: string`) pass.

const FILES = ["resume.ts", "auth.ts"];

function isLiteral(node: ts.Expression): boolean {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    return isLiteral(node.expression);
  }
  if (ts.isConditionalExpression(node)) {
    return isLiteral(node.whenTrue) || isLiteral(node.whenFalse);
  }
  if (ts.isBinaryExpression(node)) {
    // `a ?? "fallback"`, `a || "fallback"`, `"a" + b`
    return isLiteral(node.left) || isLiteral(node.right);
  }
  return ts.isStringLiteralLike(node) || ts.isTemplateExpression(node);
}

function literalErrors(source: string, fileName: string): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
      node.name.text === "error" &&
      isLiteral(node.initializer)
    ) {
      const { line } = file.getLineAndCharacterOfPosition(node.getStart());
      found.push(`${fileName}:${line + 1} ${node.getText()}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe("server action error results", () => {
  it.each(FILES)("%s returns no hardcoded error message", (name) => {
    const source = readFileSync(join(__dirname, name), "utf8");
    expect(literalErrors(source, name)).toEqual([]);
  });

  it.each([
    ['return { error: "x" };', true],
    ["return { error: `Keep it under ${max}` };", true],
    ['return { error: ok ? t("a") : "b" };', true],
    ['return { error: message ?? "fallback" };', true],
    ['return { error: "x" as const };', true],
    ['return { error: t("formInvalid") };', false],
    ["return { error: await invalidInputError(parsed.error, key) };", false],
    ["return { error: message };", false],
    ["type R = { error?: string };", false],
  ])("flags %s: %s", (snippet, flagged) => {
    const source = `async function f() { ${snippet} }`;
    expect(literalErrors(source, "probe.ts").length > 0).toBe(flagged);
  });
});
