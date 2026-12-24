import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

// Spec 0013, AC-1. Every word a user reads comes from messages/*.json, so a
// French user never meets English. This parses the UI files and fails on text
// written straight into the code: (a) JSX text, (b) a string given to a prop
// people read or hear (aria-label, placeholder, title, alt, label), (c) a
// string passed to toast, confirm or alert, (d) a string page title or
// description in `metadata` / `generateMetadata`, (e) an exported `alt`
// (Open Graph images), (f) a string `error` in a route handler's JSON body.
// Text with no letter (`·`, `{" "}`) never counts.
//
// Accepted limit: text put in a variable first and passed later
// (`const label = "Save"; <X label={label} />`) is not caught. Review and the
// French e2e walk (e2e/no-english.spec.ts) cover that case.

const ROOT = join(__dirname, "../../..");
const SRC = join(ROOT, "src");

// UI text that lives in .ts files rather than components.
const EXTRA_FILES = [
  "src/lib/resume/use-autosave.ts",
  "src/lib/resume/use-export-download.ts",
  "src/lib/resume/format.ts",
  "src/lib/docx/render-docx.ts",
  "src/app/api/resumes/export-docx/route.ts",
];

// Words that read the same in every language: the product name, font names.
const ALLOWED_LITERALS = new Set([
  "Jovra",
  "Inter",
  "Lato",
  "Lora",
  "LinkedIn",
  "GitHub",
  "PDF",
  "DOCX",
  "ATS",
  // Text editor toolbar glyphs (bold, italic, underline, strike, text color);
  // each button's translated aria-label carries its meaning.
  "B",
  "I",
  "U",
  "S",
  "A",
  "https://…",
]);

// Files not converted yet. Each slice of spec 0013 removes the files it
// converts; the list only shrinks and is empty when the spec is done.
const PENDING_FILES = new Set<string>([
  "src/app/account/page.tsx",
  "src/app/api/resumes/export-docx/route.ts",
  "src/app/builder/[resumeId]/cover-letter/page.tsx",
  "src/app/builder/[resumeId]/page.tsx",
  "src/app/builder/cover-letter/page.tsx",
  "src/app/builder/new/page.tsx",
  "src/app/builder/page.tsx",
  "src/app/dashboard/page.tsx",
  "src/app/error.tsx",
  "src/app/forgot-password/page.tsx",
  "src/app/global-error.tsx",
  "src/app/layout.tsx",
  "src/app/link-account/page.tsx",
  "src/app/login-link/page.tsx",
  "src/app/login/page.tsx",
  "src/app/not-found.tsx",
  "src/app/opengraph-image.tsx",
  "src/app/page.tsx",
  "src/app/r/[shareId]/opengraph-image.tsx",
  "src/app/r/[shareId]/page.tsx",
  "src/app/register/page.tsx",
  "src/app/reset-password/page.tsx",
  "src/app/verify-email/page.tsx",
  "src/components/builder/cover-letter-editor.tsx",
  "src/components/builder/cover-letter-preview.tsx",
  "src/components/builder/cover-letter-shell.tsx",
  "src/components/builder/keyword-gap-panel.tsx",
  "src/components/builder/resume-preview.tsx",
  "src/components/dashboard/import-resume-dialog.tsx",
  "src/components/marketing/home-signed-in-cta.tsx",
  "src/components/marketing/home-signed-out-cta.tsx",
  "src/components/marketing/upload-cv-dialog.tsx",
  "src/components/mobile-tab-bar-nav.tsx",
  "src/components/onboarding/onboarding-wizard.tsx",
  "src/components/theme-toggle.tsx",
  "src/components/ui/dialog.tsx",
  "src/components/ui/loading.tsx",
  "src/components/ui/sheet.tsx",
  "src/components/ui/toast.tsx",
]);

const READ_PROPS = new Set([
  "aria-label",
  "aria-description",
  "placeholder",
  "title",
  "alt",
  "label",
]);
const DIALOG_CALLS = new Set(["toast", "confirm", "alert"]);

const hasLetter = (text: string) => /\p{L}/u.test(text);
const counts = (text: string) => {
  const trimmed = text.trim();
  return hasLetter(trimmed) && !ALLOWED_LITERALS.has(trimmed);
};

// The string pieces an expression can evaluate to: a literal, a template, a
// branch of a conditional, either side of `??` / `||` / `+`.
function literalTexts(node: ts.Expression): string[] {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    return literalTexts(node.expression);
  }
  if (ts.isConditionalExpression(node)) {
    return [...literalTexts(node.whenTrue), ...literalTexts(node.whenFalse)];
  }
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    // `a ?? "x"`, `a || "x"`, `"x" + a` can render either side; `ok && "x"`
    // renders only the right; a comparison (`tab === "text"`) renders neither.
    if (
      op === ts.SyntaxKind.QuestionQuestionToken ||
      op === ts.SyntaxKind.BarBarToken ||
      op === ts.SyntaxKind.PlusToken
    ) {
      return [...literalTexts(node.left), ...literalTexts(node.right)];
    }
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) return literalTexts(node.right);
    return [];
  }
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isTemplateExpression(node)) {
    return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
  }
  return [];
}

const flagged = (node: ts.Expression | undefined) =>
  node !== undefined && literalTexts(node).some(counts);

function calleeName(node: ts.CallExpression): string | undefined {
  const callee = node.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) {
    // toast.error(...), window.confirm(...)
    if (ts.isIdentifier(callee.expression) && callee.expression.text === "toast") return "toast";
    if (ts.isIdentifier(callee.expression) && callee.expression.text === "window") {
      return callee.name.text;
    }
  }
  return undefined;
}

const isExported = (node: ts.Node) =>
  ts.canHaveModifiers(node) &&
  (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

// title / description strings inside a metadata object (one level of nesting
// covers `title: { default, template }` and `openGraph: { title }`).
function metadataStrings(object: ts.ObjectLiteralExpression, report: (n: ts.Node) => void) {
  for (const prop of object.properties) {
    if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue;
    const name = prop.name.text;
    if (ts.isObjectLiteralExpression(prop.initializer)) {
      metadataStrings(prop.initializer, report);
    } else if (
      (name === "title" || name === "description" || name === "default" || name === "template") &&
      flagged(prop.initializer)
    ) {
      report(prop);
    }
  }
}

export function findHardcodedText(source: string, fileName: string): string[] {
  const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const isRoute = fileName.endsWith("route.ts");
  const found: string[] = [];
  const report = (node: ts.Node, text = node.getText()) => {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart());
    found.push(`${fileName}:${line + 1} ${text.trim().replace(/\s+/g, " ")}`);
  };

  const visit = (node: ts.Node) => {
    // (a) JSX text, and a string written as a JSX child: <p>{"Hi"}</p>
    if (ts.isJsxText(node) && counts(node.text)) report(node, node.text);
    if (
      ts.isJsxExpression(node) &&
      node.expression &&
      (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent)) &&
      flagged(node.expression)
    ) {
      report(node);
    }
    // (b) props people read or hear
    if (ts.isJsxAttribute(node) && READ_PROPS.has(node.name.getText()) && node.initializer) {
      const value = node.initializer;
      if (
        ts.isStringLiteral(value)
          ? counts(value.text)
          : ts.isJsxExpression(value) && flagged(value.expression)
      ) {
        report(node);
      }
    }
    // (c) toast, confirm, alert; a toast's options object counts too
    if (ts.isCallExpression(node)) {
      const name = calleeName(node);
      if (name && DIALOG_CALLS.has(name)) {
        for (const arg of node.arguments) {
          if (flagged(arg)) report(arg);
          if (ts.isObjectLiteralExpression(arg)) {
            for (const prop of arg.properties) {
              if (
                ts.isPropertyAssignment(prop) &&
                ts.isIdentifier(prop.name) &&
                (prop.name.text === "description" || prop.name.text === "title") &&
                flagged(prop.initializer)
              ) {
                report(prop);
              }
            }
          }
        }
      }
    }
    // (d) metadata, (e) exported alt
    if (ts.isVariableStatement(node) && isExported(node)) {
      for (const decl of node.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
        if (decl.name.text === "metadata" && ts.isObjectLiteralExpression(decl.initializer)) {
          metadataStrings(decl.initializer, report);
        }
        if (decl.name.text === "alt" && flagged(decl.initializer)) report(decl);
      }
    }
    if (ts.isFunctionDeclaration(node) && node.name?.text === "generateMetadata" && node.body) {
      const returns = (inner: ts.Node) => {
        if (
          ts.isReturnStatement(inner) &&
          inner.expression &&
          ts.isObjectLiteralExpression(inner.expression)
        ) {
          metadataStrings(inner.expression, report);
        }
        if (!ts.isFunctionLike(inner)) ts.forEachChild(inner, returns);
      };
      ts.forEachChild(node.body, returns);
    }
    // (f) route handler error bodies
    if (
      isRoute &&
      ts.isPropertyAssignment(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "error" &&
      flagged(node.initializer)
    ) {
      report(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

function uiFiles(): string[] {
  const tsx = readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".tsx"))
    .map((path) => relative(ROOT, join(SRC, path)))
    .filter((path) => !/\.test\.tsx$/.test(path) && !path.startsWith("src/app/dev/"));
  return [...tsx, ...EXTRA_FILES].sort();
}

const files = uiFiles();

describe("hardcoded user facing text", () => {
  it("is not written straight into a UI file", () => {
    const findings = files
      .filter((path) => !PENDING_FILES.has(path))
      .flatMap((path) => findHardcodedText(readFileSync(join(ROOT, path), "utf8"), path));
    expect(findings).toEqual([]);
  });

  it("keeps PENDING_FILES to files that still have findings", () => {
    const done = [...PENDING_FILES].filter(
      (path) =>
        !files.includes(path) ||
        findHardcodedText(readFileSync(join(ROOT, path), "utf8"), path).length === 0,
    );
    // A converted (or deleted) file leaves the list, so it can only shrink.
    expect(done).toEqual([]);
  });

  it.each([
    ["<p>Hello there</p>", true],
    ['<p>{"Hello"}</p>', true],
    ['<p>{ok ? "Yes" : t("no")}</p>', true],
    ['<input placeholder="Full name" />', true],
    ["<button aria-label={`Remove ${name}`} />", true],
    ['<img alt="" />', false],
    ['toast.error("Couldn\'t save")', true],
    ['toast(t("saved"), { description: "Later" })', true],
    ['window.confirm("Sure?")', true],
    ['export const metadata = { title: "Builder" };', true],
    ["export const metadata = { robots: { index: false } };", false],
    ['export async function generateMetadata() { return { title: "Sign in" }; }', true],
    ['export const alt = "Resume";', true],
    ['<p>{t("hello")}</p>', false],
    ['<p>{" "}·{" "}</p>', false],
    ["<span>Jovra</span>", false],
    ['<div className="flex gap-2" data-state="open" />', false],
    ['const label = "Save"; <X label={label} />', false],
    ['<div>{tab === "text" && <Panel />}</div>', false],
    ['<p>{ok && "Saved"}</p>', true],
  ])("flags %s: %s", (snippet, expected) => {
    expect(findHardcodedText(snippet, "probe.tsx").length > 0).toBe(expected);
  });

  it("flags a string error in a route handler", () => {
    const source = 'export function GET() { return Response.json({ error: "No resume" }); }';
    expect(findHardcodedText(source, "route.ts")).toHaveLength(1);
    expect(findHardcodedText(source, "service.ts")).toHaveLength(0);
  });
});
