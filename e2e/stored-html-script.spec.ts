import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";

import { expect, test } from "./fixtures/test";

import { HTML_FIELD_MAX } from "../src/lib/validations/resume";
import { ResumeModel } from "../src/models/Resume";
import { E2E_MONGODB_URI } from "./env";
import { connectAccounts, createAccount, disconnectAccounts } from "./fixtures/accounts";
import { assertE2eMongoUri } from "./mongo-uri";
import { serverEnv } from "./server-env";

// `pnpm db:stored-html` in report mode against the e2e database (spec 0004,
// AC-5). Only the dry run runs here: it never writes, so it cannot disturb
// the dirty rows other specs seed in parallel. `--apply` cleans every dirty
// row in the database, so it stays a /check verify step on its own data.

const run = promisify(execFile);

test.beforeAll(connectAccounts);
test.afterAll(disconnectAccounts);

// A marker that may only show up in stdout if the script leaked content.
const MARKER = `leakcheck${randomBytes(4).toString("hex")}`;

const JOB = { company: "Acme", title: "Engineer", startDate: "2020-01" };

async function runDryRun() {
  assertE2eMongoUri(E2E_MONGODB_URI);
  return run(
    process.execPath,
    [
      "--conditions=react-server",
      "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
      "--import",
      "./scripts/baseline/register.mjs",
      "scripts/db/stored-html.ts",
    ],
    // The same variables the e2e server gets (CI has no .env.local), with
    // MONGODB_URI on the e2e database. A value already set wins over .env.local.
    { env: { ...process.env, ...serverEnv, MONGODB_URI: E2E_MONGODB_URI }, timeout: 120_000 },
  );
}

test("the dry run lists dirty and over cap fields by id and path only, and changes nothing", async () => {
  const account = await createAccount("stored-html-script");
  const dirty = await ResumeModel.create({
    userId: account.id,
    name: "Stored HTML Script Dirty",
    templateId: "minimal",
    employment: [
      { ...JOB, id: "e2e-script-1", description: `<p>${MARKER} clean</p>` },
      {
        ...JOB,
        id: "e2e-script-2",
        description: `<p>${MARKER}</p><img src=x onerror="alert(1)">`,
      },
    ],
    coverLetter: { body: `<a href="//evil.com">${MARKER}</a>` },
  });
  const overCapValue = `<p>${MARKER}${"a".repeat(HTML_FIELD_MAX)}</p>`;
  const overCap = await ResumeModel.create({
    userId: account.id,
    name: "Stored HTML Script Over Cap",
    templateId: "minimal",
    education: [
      {
        id: "e2e-script-3",
        school: "Uni",
        degree: "BSc",
        startDate: "2016-09",
        description: overCapValue,
      },
    ],
  });
  const before = await ResumeModel.find({ _id: { $in: [dirty._id, overCap._id] } })
    .sort({ _id: 1 })
    .lean();

  try {
    const { stdout } = await runDryRun();

    // covers: AC-5, report only mode and its totals.
    expect(stdout).toContain("Database: jovra_e2e");
    expect(stdout).toContain("Mode: report only");
    expect(stdout).toMatch(/Resumes scanned: +\d+/);
    expect(stdout).toMatch(/Fields over the cap: +\d+/);

    // covers: AC-5, each changed field as `<resumeId> <path>`; the clean one is not listed.
    const lines = stdout.split("\n").map((line) => line.trim());
    expect(lines).toContain(`${dirty.id} employment.1.description`);
    expect(lines).toContain(`${dirty.id} coverLetter.body`);
    expect(lines).not.toContain(`${dirty.id} employment.0.description`);

    // covers: AC-5, an over cap field reports its exact length.
    expect(lines).toContain(`${overCap.id} education.0.description ${overCapValue.length}`);

    // covers: AC-5, ids and paths only, never the stored HTML.
    expect(stdout).not.toContain(MARKER);
    expect(stdout).not.toContain("onerror");
    expect(stdout).not.toContain("evil.com");

    // covers: AC-5, the dry run writes nothing: values and updatedAt are untouched.
    const after = await ResumeModel.find({ _id: { $in: [dirty._id, overCap._id] } })
      .sort({ _id: 1 })
      .lean();
    expect(after).toEqual(before);
  } finally {
    await ResumeModel.deleteMany({ _id: { $in: [dirty._id, overCap._id] } });
  }
});
