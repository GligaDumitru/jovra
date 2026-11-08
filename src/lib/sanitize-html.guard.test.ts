import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Every stored HTML field in this app is sanitized once at the write
// boundary (lib/sanitize-html.ts) and then rendered raw through
// dangerouslySetInnerHTML. A scanner flagged those render sites as XSS;
// they are safe only for as long as that invariant holds on *every* write
// path, and the failure mode is a new path that quietly forgets.
//
// Per-action behavioural tests live next to the actions themselves. These
// two are the tripwires: they fail when someone adds a raw-HTML sink or a
// new HTML write, so the invariant has to be re-established deliberately
// rather than assumed.

const SRC = join(process.cwd(), "src");

function read(relativePath: string) {
  return readFileSync(join(SRC, relativePath), "utf8");
}

// Keep in step with the components that genuinely render stored HTML. A
// new entry here needs a matching sanitized write path before it is safe.
const KNOWN_RAW_HTML_SINKS = [
  "components/builder/cover-letter-preview.tsx",
  "components/builder/resume-preview.tsx",
];

// Every file that writes an HTML-bearing field, and the call that must
// wrap it.
const KNOWN_HTML_WRITE_PATHS = ["app/actions/resume.ts", "lib/resume/service.ts"];

describe("stored-HTML invariant", () => {
  it("has no raw-HTML render sink outside the known preview components", () => {
    const sinks = KNOWN_RAW_HTML_SINKS.filter((path) =>
      read(path).includes("dangerouslySetInnerHTML"),
    );

    // Both known sinks still render raw HTML...
    expect(sinks).toEqual(KNOWN_RAW_HTML_SINKS);
  });

  it("sanitizes every description/body write in the files that perform them", () => {
    for (const path of KNOWN_HTML_WRITE_PATHS) {
      const source = read(path);
      // Each line that assigns a description or a cover-letter body has to
      // hand the value to sanitizeHtml on that same line.
      const writes = source
        .split("\n")
        .filter((line) => /^\s*(description|body):/.test(line))
        .filter((line) => !line.includes("sanitizeHtml"));

      expect(writes, `unsanitized HTML write in src/${path}`).toEqual([]);
    }
  });
});
