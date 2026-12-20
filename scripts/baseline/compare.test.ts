import { describe, expect, it, vi } from "vitest";

import { compareMeasurements, parseBaseline } from "./compare";
import {
  COVERAGE_KEYS,
  KEY_ROUTES,
  LIGHTHOUSE_PAGES,
  SERVER_TIMING_KEYS,
  TOLERANCES,
  type Baseline,
  type LighthousePage,
  type Measurement,
} from "./types";

// e2e/env loads .env.local into the worker; nothing here needs it.
vi.mock("../../e2e/env", () => ({
  E2E_BASE_URL: "http://localhost:3100",
  E2E_VISUAL_SHARE_ID: "share",
  VISUAL_RESUME_IDS: { minimal: "65a000000000000000000001" },
}));

const fill = <K extends string, V>(keys: readonly K[], value: V) =>
  Object.fromEntries(keys.map((key) => [key, value])) as Record<K, V>;

const typing = (fullNameP90: number, descriptionP90: number) => ({
  "full name": { medianMs: 16, p90Ms: fullNameP90, maxMs: 120, measuredKeys: 12 },
  "employment description": { medianMs: 40, p90Ms: descriptionP90, maxMs: 240, measuredKeys: 40 },
});

function measurement(overrides: Partial<Measurement> = {}): Measurement {
  return {
    meta: { sha: "abc", recordedAt: "", node: "v24", os: "darwin", cpu: "M1", ciRunId: "1" },
    coverage: fill(COVERAGE_KEYS, 90),
    audit: {
      prod: { low: 0, moderate: 0, high: 0, critical: 0, ids: [] },
      all: { low: 0, moderate: 0, high: 0, critical: 0 },
    },
    bundle: { routes: fill(KEY_ROUTES, 1000), totalGzipBytes: 5000 },
    lighthouse: fill(Object.keys(LIGHTHOUSE_PAGES) as LighthousePage[], {
      score: 90,
      lcpMs: 1000,
      tbtMs: 100,
      cls: 0,
      fcpMs: 800,
      scriptBytes: 1000,
    }),
    server: fill(SERVER_TIMING_KEYS, { medianMs: 100, p90Ms: 120 }),
    typing: typing(100, 200),
    ...overrides,
  };
}

const current = (overrides: Partial<Measurement> = {}) => ({
  ...measurement(overrides),
  prodSeverities: {},
});

function v3Baseline(overrides: Partial<Baseline> = {}): Baseline {
  return { ...measurement(), schemaVersion: 3, tolerances: TOLERANCES, ...overrides };
}

// A version 2 file: no typing block and no typing tolerance.
function v2Baseline(): Baseline {
  const baseline: Baseline = {
    ...measurement(),
    schemaVersion: 2,
    tolerances: { ...TOLERANCES },
  };
  delete baseline.typing;
  delete baseline.tolerances.typingIncreasePercent;
  return baseline;
}

const typingRows = (rows: ReturnType<typeof compareMeasurements>) =>
  rows.filter((row) => row.metric.startsWith("typing "));

describe("parseBaseline", () => {
  it("loads a version 2 and a version 3 file", () => {
    expect(parseBaseline(JSON.stringify(v2Baseline()), "b.json").schemaVersion).toBe(2);
    expect(parseBaseline(JSON.stringify(v3Baseline()), "b.json").typing).toEqual(typing(100, 200));
  });

  it("refuses any other version", () => {
    expect(() =>
      parseBaseline(JSON.stringify({ ...v3Baseline(), schemaVersion: 1 }), "b.json"),
    ).toThrow(/b.json uses schema version 1, this script reads 2 and 3/);
  });
});

describe("compareMeasurements typing rows", () => {
  it("prints four rows, median and p90 for both fields", () => {
    expect(
      typingRows(compareMeasurements(v3Baseline(), current())).map((row) => row.metric),
    ).toEqual([
      "typing full name median",
      "typing full name p90",
      "typing employment description median",
      "typing employment description p90",
    ]);
  });

  it("marks every typing row no baseline against a version 2 file, never fail", () => {
    const rows = typingRows(compareMeasurements(v2Baseline(), current()));
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row).toMatchObject({ baseline: "none", delta: "", verdict: "no baseline" });
    }
  });

  it("warns above 15% slower, passes at or below it, and never fails", () => {
    const rows = typingRows(
      compareMeasurements(v3Baseline(), current({ typing: typing(115, 400) })),
    );
    expect(rows[1]).toMatchObject({
      metric: "typing full name p90",
      baseline: "100 ms",
      current: "115 ms",
      delta: "+15 ms (+15%)",
      verdict: "pass",
    });
    expect(rows[3]).toMatchObject({ delta: "+200 ms (+100%)", verdict: "warn" });
    expect(rows.some((row) => row.verdict === "fail")).toBe(false);
  });

  it("passes a faster run, lower being better", () => {
    const rows = typingRows(
      compareMeasurements(v3Baseline(), current({ typing: typing(50, 100) })),
    );
    expect(rows[1]).toMatchObject({ delta: "-50 ms (-50%)", verdict: "pass" });
  });

  it("uses the file's own typing tolerance when it has one", () => {
    const baseline = v3Baseline({ tolerances: { ...TOLERANCES, typingIncreasePercent: 50 } });
    const rows = typingRows(compareMeasurements(baseline, current({ typing: typing(140, 200) })));
    expect(rows[1].verdict).toBe("pass");
  });

  it("refuses a current run with no typing block", () => {
    expect(() => compareMeasurements(v3Baseline(), current({ typing: undefined }))).toThrow(
      /current run has no typing full name median/,
    );
  });
});
