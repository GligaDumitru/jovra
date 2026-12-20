import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { format, resolveConfig } from "prettier";

import { E2E_MONGODB_URI } from "../../e2e/env";
import globalSetup from "../../e2e/global-setup";
import { assertE2eMongoUri } from "../../e2e/mongo-uri";
import {
  build,
  collectAudit,
  collectBundle,
  collectCoverage,
  collectMeta,
  findGreenCiRun,
  hasUncommittedChanges,
} from "./collect";
import {
  compareMeasurements,
  isLighthouseSuspect,
  machineDifferences,
  parseBaseline,
} from "./compare";
import { assertChromeInstalled, collectLighthouse } from "./lighthouse";
import { renderBaselineMarkdown, renderCompareTable } from "./report";
import { assertPortFree, startServer } from "./server";
import { collectServerTimings } from "./server-timings";
import {
  BASELINE_JSON,
  BASELINE_MD,
  SCHEMA_VERSION,
  TOLERANCES,
  WORK_DIR,
  type Baseline,
} from "./types";
import { collectTyping } from "./typing";

async function measure(isSuspect?: Parameters<typeof collectLighthouse>[0]) {
  // Cheap refusals first, before minutes of measuring.
  assertE2eMongoUri(E2E_MONGODB_URI);
  await assertChromeInstalled();
  await assertPortFree();

  const meta = collectMeta();
  console.log("\nCoverage");
  const coverage = collectCoverage();
  console.log("\nAdvisories");
  const auditResult = collectAudit();
  console.log("\nBuild and bundle size");
  build();
  const bundle = collectBundle();

  console.log("\nLighthouse");
  const stopServer = await startServer();
  try {
    await globalSetup();
    const lighthouse = await collectLighthouse(isSuspect);
    console.log("\nServer timings");
    const server = await collectServerTimings();
    console.log("\nTyping");
    const typing = await collectTyping();
    return { meta, coverage, ...auditResult, bundle, lighthouse, server, typing };
  } finally {
    await stopServer();
  }
}

async function writeFormatted(file: string, content: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  const config = await resolveConfig(file);
  writeFileSync(file, await format(content, { ...config, filepath: file }));
}

async function record() {
  const startedDirty = hasUncommittedChanges();
  const { meta, coverage, audit, bundle, lighthouse, server, typing } = await measure();
  meta.ciRunId = findGreenCiRun(meta.sha);

  const baseline: Baseline = {
    schemaVersion: SCHEMA_VERSION,
    meta,
    coverage,
    audit,
    bundle,
    lighthouse,
    server,
    typing,
    tolerances: TOLERANCES,
  };
  await writeFormatted(BASELINE_JSON, JSON.stringify(baseline));
  await writeFormatted(BASELINE_MD, renderBaselineMarkdown(baseline));
  console.log(`\nWrote ${BASELINE_JSON} and ${BASELINE_MD}.`);

  if (startedDirty) {
    console.warn(
      `\nWARNING: the working tree had uncommitted changes, so these numbers may not describe ${meta.sha}.\n` +
        "Do not commit this baseline.",
    );
  }
  if (!meta.ciRunId) {
    console.warn(
      `\nWARNING: no green CI run found for ${meta.sha}, so ciRunId is null.\n` +
        "This baseline is fine for trying things out, but do not commit it: record it from a\n" +
        "pushed commit on main whose CI run passed, with gh signed in.",
    );
  }
}

function readBaseline(): Baseline {
  if (!existsSync(BASELINE_JSON)) {
    throw new Error(`${BASELINE_JSON} does not exist yet. Run "pnpm baseline" first.`);
  }
  return parseBaseline(readFileSync(BASELINE_JSON, "utf8"), BASELINE_JSON);
}

async function compare() {
  const baseline = readBaseline();
  const current = await measure(isLighthouseSuspect(baseline));
  const rows = compareMeasurements(baseline, current);
  const differences = machineDifferences(baseline.meta, current.meta);

  mkdirSync(WORK_DIR, { recursive: true });
  writeFileSync(
    `${WORK_DIR}/compare.json`,
    JSON.stringify({ baselineSha: baseline.meta.sha, current, differences, rows }, null, 2),
  );

  console.log("");
  if (differences.length) {
    console.warn(
      `WARNING: not the machine the baseline was recorded on, so treat every Lighthouse and server row as advisory.\n${differences.map((difference) => `  ${difference}`).join("\n")}\n`,
    );
  }
  console.log(renderCompareTable(rows));

  const count = (verdict: string) => rows.filter((row) => row.verdict === verdict).length;
  const missing = count("no baseline");
  console.log(
    `\n${count("fail")} fail, ${count("warn")} warn, ${count("pass")} pass` +
      (missing ? `, ${missing} with no baseline` : ""),
  );
  if (count("fail")) {
    process.exitCode = 1;
  }
}

const commands: Record<string, () => Promise<void>> = { record, compare };
const command = commands[process.argv[2] ?? ""];
if (!command) {
  console.error("Usage: run.ts record | compare");
  process.exit(1);
}
try {
  await command();
} catch (error) {
  console.error(`\n${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
