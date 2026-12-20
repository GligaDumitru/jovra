import {
  COVERAGE_KEYS,
  DEFAULT_TYPING_INCREASE_PERCENT,
  KEY_ROUTES,
  LIGHTHOUSE_PAGES,
  READABLE_SCHEMA_VERSIONS,
  SERVER_TIMING_KEYS,
  SEVERITIES,
  TYPING_FIELDS,
  type AuditResult,
  type Baseline,
  type LighthouseMetrics,
  type LighthousePage,
  type Measurement,
  type Tolerances,
  type TypingField,
} from "./types";

// "info" rows are recorded and shown, never judged. "no baseline" marks a
// row the baseline file has no value for (a version 2 file has no typing).
type Verdict = "pass" | "warn" | "fail" | "info" | "no baseline";
export type Row = {
  metric: string;
  baseline: string;
  current: string;
  delta: string;
  verdict: Verdict;
};

const round = (value: number, digits: number) => Number(value.toFixed(digits));
const signed = (value: number, unit = "") => `${value > 0 ? "+" : ""}${value}${unit}`;
const percentChange = (before: number, after: number) =>
  before === 0 ? (after === 0 ? 0 : Infinity) : ((after - before) / before) * 100;

function isScoreWorse(before: number, after: number, tolerances: Tolerances) {
  return before - after > tolerances.lighthouseScoreDropPoints;
}

function isLcpWorse(before: number, after: number, tolerances: Tolerances) {
  return percentChange(before, after) > tolerances.lcpIncreasePercent;
}

export function isLighthouseSuspect(baseline: Baseline) {
  return (page: LighthousePage, current: LighthouseMetrics) => {
    const before = baseline.lighthouse[page];
    return (
      isScoreWorse(before.score, current.score, baseline.tolerances) ||
      isLcpWorse(before.lcpMs, current.lcpMs, baseline.tolerances)
    );
  };
}

// Lab speed only means something on the same machine and runtime.
// A version 2 file loads too; its typing rows compare as "no baseline".
export function parseBaseline(json: string, source: string): Baseline {
  const baseline = JSON.parse(json) as Baseline;
  if (!READABLE_SCHEMA_VERSIONS.includes(baseline.schemaVersion)) {
    throw new Error(
      `${source} uses schema version ${baseline.schemaVersion}, this script reads ${READABLE_SCHEMA_VERSIONS.join(" and ")}. Record a new baseline.`,
    );
  }
  return baseline;
}

export function machineDifferences(baseline: Measurement["meta"], current: Measurement["meta"]) {
  const major = (version: string) => version.split(".")[0];
  const pairs: [string, string, string][] = [
    ["CPU", baseline.cpu, current.cpu],
    ["OS", baseline.os, current.os],
    ["Node major", major(baseline.node), major(current.node)],
  ];
  return pairs
    .filter(([, before, after]) => before !== after)
    .map(([label, before, after]) => `${label} differs: baseline "${before}", now "${after}"`);
}

export function compareMeasurements(
  baseline: Baseline,
  current: Omit<Measurement, "audit"> & AuditResult,
): Row[] {
  const { tolerances } = baseline;
  const rows: Row[] = [];

  for (const key of COVERAGE_KEYS) {
    const before = baseline.coverage[key];
    const after = current.coverage[key];
    // Rounded first: 90.05 - 90 is slightly more than 0.05 in floating point.
    const delta = round(after - before, 4);
    rows.push({
      metric: `coverage ${key}`,
      baseline: `${before}%`,
      current: `${after}%`,
      delta: signed(delta, " pt"),
      verdict: -delta > tolerances.coverageDropPoints ? "fail" : "pass",
    });
  }

  const known = new Set(baseline.audit.prod.ids);
  const fresh = current.audit.prod.ids.filter((id) => !known.has(id));
  const freshSeverities = fresh.map((id) => current.prodSeverities[id]);
  rows.push({
    metric: "new production advisories",
    baseline: `${known.size} known`,
    current: `${current.audit.prod.ids.length} found`,
    delta: fresh.length
      ? fresh.map((id) => `${id} (${current.prodSeverities[id]})`).join(", ")
      : "none new",
    verdict: freshSeverities.some((severity) => severity !== "low")
      ? "fail"
      : fresh.length
        ? "warn"
        : "pass",
  });
  for (const severity of SEVERITIES) {
    const before = baseline.audit.all[severity];
    const after = current.audit.all[severity];
    rows.push({
      metric: `all dependencies, ${severity}`,
      baseline: String(before),
      current: String(after),
      delta: signed(after - before),
      verdict: "info",
    });
  }

  const bundleRow = (metric: string, before: number, after: number, breach: Verdict): Row => {
    const change = percentChange(before, after);
    return {
      metric,
      baseline: `${before} B`,
      current: `${after} B`,
      delta: `${signed(after - before, " B")} (${signed(round(change, 2), "%")})`,
      verdict: change > tolerances.bundleIncreasePercent ? breach : "pass",
    };
  };
  for (const route of KEY_ROUTES) {
    rows.push(
      bundleRow(`JS ${route}`, baseline.bundle.routes[route], current.bundle.routes[route], "fail"),
    );
  }
  rows.push(
    bundleRow(
      "JS all routes",
      baseline.bundle.totalGzipBytes,
      current.bundle.totalGzipBytes,
      "warn",
    ),
  );

  for (const page of Object.keys(LIGHTHOUSE_PAGES) as LighthousePage[]) {
    const before = baseline.lighthouse[page];
    const after = current.lighthouse[page];
    const row = (label: string, key: keyof LighthouseMetrics, unit: string, verdict: Verdict) =>
      rows.push({
        metric: `${label} ${page}`,
        baseline: `${before[key]}${unit}`,
        current: `${after[key]}${unit}`,
        delta: signed(round(after[key] - before[key], 4), unit),
        verdict,
      });
    row(
      "score",
      "score",
      "",
      isScoreWorse(before.score, after.score, tolerances) ? "warn" : "pass",
    );
    row("LCP", "lcpMs", " ms", isLcpWorse(before.lcpMs, after.lcpMs, tolerances) ? "warn" : "pass");
    row("TBT", "tbtMs", " ms", "info");
    row("CLS", "cls", "", "info");
    row("FCP", "fcpMs", " ms", "info");
    row("script transfer", "scriptBytes", " B", "info");
  }

  // Spec 0009, AC-2: a human judges these, so a slower median only warns.
  for (const key of SERVER_TIMING_KEYS) {
    const before = baseline.server[key].medianMs;
    const after = current.server[key].medianMs;
    const change = percentChange(before, after);
    rows.push({
      metric: `server ${key} median`,
      baseline: `${before} ms`,
      current: `${after} ms`,
      delta: `${signed(after - before, " ms")} (${signed(round(change, 1), "%")})`,
      verdict: change > tolerances.serverIncreasePercent ? "warn" : "pass",
    });
  }

  // Spec 0010, AC-2: lower is better, and a slower key only warns.
  const typingLimit = tolerances.typingIncreasePercent ?? DEFAULT_TYPING_INCREASE_PERCENT;
  for (const field of Object.keys(TYPING_FIELDS) as TypingField[]) {
    for (const [label, key] of [
      ["median", "medianMs"],
      ["p90", "p90Ms"],
    ] as const) {
      const metric = `typing ${field} ${label}`;
      const after = current.typing?.[field][key];
      if (after === undefined) {
        throw new Error(`The current run has no ${metric}.`);
      }
      const before = baseline.typing?.[field][key];
      if (before === undefined) {
        rows.push({
          metric,
          baseline: "none",
          current: `${after} ms`,
          delta: "",
          verdict: "no baseline",
        });
        continue;
      }
      const change = percentChange(before, after);
      rows.push({
        metric,
        baseline: `${before} ms`,
        current: `${after} ms`,
        delta: `${signed(after - before, " ms")} (${signed(round(change, 1), "%")})`,
        verdict: change > typingLimit ? "warn" : "pass",
      });
    }
  }
  return rows;
}
