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
const ALLOWED_RAW_HTML_SINKS = [
  "components/builder/cover-letter-preview.tsx",
  "components/builder/resume-preview.tsx",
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
  return HTML_WRITE_PATTERNS.some((pattern) => pattern.test(line));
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

  it("sanitizes every description/body write in every file that persists resume data", () => {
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
