import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { CHECKED_SECTIONS } from "@/lib/resume/section-versions";

// Spec 0014, key invariant: every write to a checked section of an existing
// resume moves that section's counter in the same operation. A write that
// forgets it lets a stale tab overwrite the change without a conflict. This
// guard reads the update of every resume write in src/ and scripts/ and
// fails when it touches a checked section, or may (a spread, a computed
// key), with no `sectionVersions` in the same call.

const ROOT = path.resolve(__dirname, "../../..");
const DIRS = ["src", "scripts"];

// "file function", and why it may leave the counter alone.
const EXEMPT = new Map([
  // Creates a draft, or loses that race to a sibling save. Its `$set` type
  // leaves out every checked section but the photo.
  ["src/lib/resume/service.ts upsertAnonDraft", "never carries a checked section"],
  // Readers already see the cleaned value, so no tab has seen anything else.
  ["src/lib/resume/stored-html-plan.ts", "stored HTML cleanup"],
  ["scripts/db/stored-html.ts", "stored HTML cleanup, runs that plan"],
]);

// The position of the update among each write's arguments.
const WRITES = new Map([
  ["updateOne", 1],
  ["updateMany", 1],
  ["findOneAndUpdate", 1],
  ["findByIdAndUpdate", 1],
  ["replaceOne", 1],
  ["findOneAndReplace", 1],
  ["bulkWrite", 0],
]);

// The photo has its own path and is never checked (AC-2).
const PHOTO = "personalDetails.photo";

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

const isChecked = (key: string) =>
  key !== PHOTO && (CHECKED_SECTIONS as readonly string[]).includes(key.split(".")[0]);

function findings(fileName: string, source: string) {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const found: { line: number; where: string }[] = [];
  const declared = new Map<string, ts.Expression>();
  const collections = new Set<string>();

  // Whether an update writes, or may write, a checked section.
  function touches(node: ts.Node): boolean {
    if (ts.isIdentifier(node)) {
      const value = declared.get(node.text);
      return value ? touches(value) : true;
    }
    if (ts.isObjectLiteralExpression(node)) {
      return node.properties.some((property) => {
        if (ts.isSpreadAssignment(property)) {
          return true;
        }
        const { name } = property;
        if (
          !name ||
          (ts.isComputedPropertyName(name) && !ts.isStringLiteralLike(name.expression))
        ) {
          return true;
        }
        const key = ts.isComputedPropertyName(name)
          ? (name.expression as ts.StringLiteral).text
          : (name as ts.Identifier | ts.StringLiteral).text;
        if (isChecked(key)) {
          return true;
        }
        return key.startsWith("$") && ts.isPropertyAssignment(property)
          ? touches(property.initializer)
          : false;
      });
    }
    return true;
  }

  function functionName(node: ts.Node): string {
    for (let at: ts.Node | undefined = node; at; at = at.parent) {
      if (ts.isFunctionDeclaration(at) && at.name) {
        return at.name.text;
      }
    }
    return "";
  }

  const collect = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      declared.set(node.name.text, node.initializer);
      if (/\.collection\(\s*["']resumes["']\s*\)$/.test(node.initializer.getText(file))) {
        collections.add(node.name.text);
      }
    }
    ts.forEachChild(node, collect);
  };
  collect(file);

  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const position = WRITES.get(node.expression.name.text);
      const target = node.expression.expression.getText(file);
      const onResumes =
        /^ResumeModel\b/.test(target) ||
        collections.has(target) ||
        /\.collection\(\s*["']resumes["']\s*\)$/.test(target);
      const update = position === undefined ? undefined : node.arguments[position];
      if (
        onResumes &&
        update &&
        touches(update) &&
        !node.getText(file).includes("sectionVersions")
      ) {
        found.push({
          line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
          where: functionName(node),
        });
      }
    }
    // A hydrated document changed in place, then saved: `resume.skills = …`.
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      /^resume\./.test(node.left.getText(file)) &&
      isChecked(node.left.getText(file).slice("resume.".length))
    ) {
      found.push({
        line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
        where: functionName(node),
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe("every write to a checked section moves its counter", () => {
  it("finds no write that skips it outside the exempt ones", () => {
    const offenders = DIRS.flatMap((dir) => sourceFiles(path.join(ROOT, dir))).flatMap((file) => {
      const relative = path.relative(ROOT, file).split(path.sep).join("/");
      return findings(relative, readFileSync(file, "utf8"))
        .filter(({ where }) => !EXEMPT.has(relative) && !EXEMPT.has(`${relative} ${where}`))
        .map(({ line, where }) => `${relative}:${line} (${where})`);
    });
    expect(offenders).toEqual([]);
  });

  // The guard itself, so a broken scanner cannot pass by finding nothing.
  it.each([
    ["a section", "ResumeModel.updateOne(f, { $set: { skills: [] } });"],
    ["a field in one", 'ResumeModel.updateOne(f, { $set: { "personalDetails.fullName": "x" } });'],
    ["a push", 'ResumeModel.updateOne(f, { $push: { "customSections.$.items": item } });'],
    ["a computed key", "ResumeModel.updateOne(f, { $push: { [section]: item } });"],
    ["a spread", "ResumeModel.findOneAndUpdate(f, { $set: { ...input } });"],
    ["an update in a variable", "const u = { $set: { links } }; ResumeModel.updateMany(f, u);"],
    ["an unknown update", "ResumeModel.updateOne(f, build());"],
    ["the raw collection", 'db.collection("resumes").updateOne(f, { $set: { links: [] } });'],
    ["a named collection", 'const c = db.collection("resumes"); c.bulkWrite(operations);'],
    ["a hydrated document", "resume.skills = [];"],
  ])("flags %s written without its counter", (_name, source) => {
    expect(findings("a.ts", source)).toHaveLength(1);
  });

  it.each([
    [
      "a counted write",
      'ResumeModel.updateOne(f, { $set: { skills }, $inc: { "sectionVersions.skills": 1 } });',
    ],
    ["a setting", "ResumeModel.updateOne(f, { $set: { name, templateId } });"],
    [
      "the photo",
      'const u = { $set: { "personalDetails.photo": p } }; ResumeModel.updateOne(f, u);',
    ],
    ["another model", "UserModel.updateOne(f, { $set: { ...input } });"],
  ])("accepts %s", (_name, source) => {
    expect(findings("a.ts", source)).toEqual([]);
  });
});
