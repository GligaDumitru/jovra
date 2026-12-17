import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

// Every stored HTML field in this app is sanitized once at the write
// boundary (lib/sanitize-html.ts) and then rendered raw through
// dangerouslySetInnerHTML. A scanner flagged those render sites as XSS;
// they are safe only for as long as that invariant holds on *every* write
// path, and the failure mode is a new path that quietly forgets.
//
// Per-action behavioural tests live next to the actions themselves. These
// are the tripwires. They walk the whole source tree rather than a list of
// known files, because a list can only catch a change to a file someone
// already thought about — and the risk is the file nobody did.

const SRC = join(process.cwd(), "src");

function sourceFiles(dir: string = SRC): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(full);
    }
    if (!/\.(ts|tsx)$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) {
      return [];
    }
    return [full];
  });
}

function repoPath(absolute: string) {
  return relative(SRC, absolute).split(sep).join("/");
}

// The components that genuinely render stored HTML. Adding one here is a
// deliberate act that needs a sanitized write path behind it.
// Each sink renders through the browser cleaning wall, `cleanHtml`
// (spec 0007, AC-8); the second test below checks that.
const ALLOWED_RAW_HTML_SINKS = [
  "components/builder/clean-html.tsx",
  "components/builder/cover-letter-preview.tsx",
];

// The HTML-bearing fields. A write to one of these has to go through
// sanitizeHtml on the same line.
const HTML_FIELDS = "(?:description|body)";

// Which files get checked is itself discovered: any file that persists
// resume data. A hardcoded list can only catch a change to a file someone
// already thought about, and scanning every file instead sweeps in Zod
// schemas, defaults and toast copy — noise that gets a guard switched
// off. Persisting the data is the thing that makes the field dangerous.
const PERSISTS_RESUME_DATA = [
  /\bsaveResumeSection\s*\(/,
  /\bResumeModel\.(create|insertMany|updateOne|updateMany|findOneAndUpdate|findByIdAndUpdate)\s*\(/,
];

// Object property (`description: value`) and plain assignment
// (`entry.description = value`) both store the field, so both count.
// Not anchored to the start of a line: a single-line object literal
// passed straight into a save call is the easy way to slip past a
// line-anchored pattern.
const HTML_WRITE_PATTERNS = [
  new RegExp(`(?:^|[{,(]|\\s)${HTML_FIELDS}:`),
  new RegExp(`\\.${HTML_FIELDS}\\s*=(?!=)`),
];

// Naming the field is not the only way to store it. A write that pushes a
// whole entry object — `$push: { [section]: data }` — stores its
// `description` without the word appearing anywhere on the line, so the
// patterns above read the file as clean. That is exactly how the undo
// tombstone path carried unsanitized HTML back into a live resume.
//
// `$push`/`$addToSet` always append a whole entry, so they always count.
// `$set` is only suspect when its key is computed: the literal-key `$set`s
// in this codebase write a single scalar at a known dot-path, and the
// field-name patterns above already cover those.
const WHOLE_ENTRY_WRITE_PATTERNS = [/\$(?:push|addToSet):/, /\$(?:set|setOnInsert):\s*\{\s*\[/];

// Prettier wraps at 100 columns, so a long value lands on the line after
// its property name. Checking only the line the field appears on would
// then read an unsanitized multiline write as clean — and would reject a
// perfectly good sanitized one. The window is the field's own line plus
// the next few, which covers any wrap this formatter produces.
const WRITE_LOOKAHEAD_LINES = 3;

// Lines that name the field but do not store it.
function isWrite(line: string) {
  if (isComment(line)) {
    return false;
  }
  return [...HTML_WRITE_PATTERNS, ...WHOLE_ENTRY_WRITE_PATTERNS].some((pattern) =>
    pattern.test(line),
  );
}

function isComment(line: string) {
  return /^\s*(\/\/|\*|\/\*)/.test(line);
}

function persistsResumeData(source: string) {
  const code = source
    .split("\n")
    .filter((line) => !isComment(line))
    .join("\n");
  return PERSISTS_RESUME_DATA.some((pattern) => pattern.test(code));
}

describe("stored-HTML invariant", () => {
  it("renders raw HTML only in the components allowed to", () => {
    const sinks = sourceFiles()
      .filter((file) =>
        readFileSync(file, "utf8")
          .split("\n")
          // A mention in a comment is not a sink.
          .some((line) => !isComment(line) && /dangerouslySetInnerHTML\s*[=:]/.test(line)),
      )
      .map(repoPath)
      .sort();

    expect(sinks).toEqual([...ALLOWED_RAW_HTML_SINKS].sort());
  });

  it("cleans in the browser at every raw HTML sink (spec 0007, AC-8)", () => {
    for (const sink of ALLOWED_RAW_HTML_SINKS) {
      const source = readFileSync(join(SRC, sink), "utf8");
      const sinkLines = source
        .split("\n")
        .filter((line) => !isComment(line) && /dangerouslySetInnerHTML\s*[=:]/.test(line));
      for (const line of sinkLines) {
        expect(line, sink).toMatch(/__html:\s*(cleanHtml\(|clean\b)/);
      }
      expect(source, sink).toMatch(/from "@\/lib\/clean-html"/);
    }
  });

  it("sanitizes every description/body and whole-entry write in every file that persists resume data", () => {
    const persisting = sourceFiles().filter((file) =>
      persistsResumeData(readFileSync(file, "utf8")),
    );

    // If this ever reaches zero the guard has quietly stopped guarding
    // anything — a rename of saveResumeSection would do it.
    expect(persisting.length).toBeGreaterThan(0);

    const offenders = persisting
      .flatMap((file) => {
        const path = repoPath(file);
        const lines = readFileSync(file, "utf8").split("\n");
        return lines
          .map((line, index) => ({
            path,
            line: index + 1,
            text: line.trim(),
            // The value may have wrapped onto the following lines.
            expression: lines.slice(index, index + 1 + WRITE_LOOKAHEAD_LINES).join(" "),
          }))
          .filter(({ text, expression }) => isWrite(text) && !expression.includes("sanitizeHtml"));
      })
      .map(({ path, line, text }) => `src/${path}:${line} ${text}`);

    expect(offenders).toEqual([]);
  });
});

// The scan above can only fail on code that exists. These cover the
// patterns themselves, so a future simplification of the regexes can't
// quietly stop matching the shape that caused the original miss.
describe("the guard's own write detection", () => {
  it("flags a computed-key $push, the shape that stored HTML without naming the field", () => {
    expect(isWrite("      $push: { [tombstone.section]: tombstone.data },")).toBe(true);
  });

  it("flags a literal-key $push of a whole entry", () => {
    expect(isWrite('        { $push: { "customSections.$.items": tombstone.data } },')).toBe(true);
  });

  it("flags a computed-key $set", () => {
    expect(isWrite("    { $set: { [field]: value } },")).toBe(true);
  });

  it("still flags a bare description property and a direct assignment", () => {
    expect(isWrite("    description: entry.description,")).toBe(true);
    expect(isWrite("    entry.description = raw;")).toBe(true);
  });

  it("does not flag a literal-key $set of a single scalar", () => {
    expect(isWrite('    { $set: { "personalDetails.photo": photo } },')).toBe(false);
    expect(isWrite("    { $set: { archivedAt: new Date() } },")).toBe(false);
  });

  it("does not flag a comment that mentions a write", () => {
    expect(isWrite("// whole-subdocument $set would drop the stored one")).toBe(false);
    expect(isWrite("  // description is sanitized above")).toBe(false);
  });

  it("does not flag reading the field", () => {
    expect(isWrite("  if (item.description) {")).toBe(false);
    expect(isWrite("  const text = entry.description === other.description;")).toBe(false);
  });
});
