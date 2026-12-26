import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// Spec 0013, AC-5: every new resume row is inserted through createResumeRow,
// so none is created without a documentLanguage and a name in that language.

const SOURCE = readFileSync(path.join(__dirname, "service.ts"), "utf8");

describe("resume row creation in the resume service", () => {
  it("calls ResumeModel.create only inside createResumeRow", () => {
    const creates = SOURCE.split("\n").filter((line) => line.includes("ResumeModel.create("));
    expect(creates).toHaveLength(1);

    const start = SOURCE.indexOf("async function createResumeRow(");
    expect(start, "createResumeRow is defined").toBeGreaterThan(-1);
    expect(SOURCE.slice(start, SOURCE.indexOf("\n}\n", start))).toContain(creates[0].trim());
  });

  it("never inserts rows another way", () => {
    expect(SOURCE).not.toMatch(/ResumeModel\.(insertMany|bulkWrite)\(|new ResumeModel\(/);
  });

  it("is used by the five create paths", () => {
    const calls = SOURCE.match(/await createResumeRow\(/g) ?? [];
    expect(calls.length).toBeGreaterThanOrEqual(5);
  });
});
