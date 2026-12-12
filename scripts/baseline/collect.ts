import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import { gzipSync } from "node:zlib";

import { serverEnv } from "../../e2e/server-env";
import { startEnv } from "./register.mjs";
import {
  COVERAGE_KEYS,
  KEY_ROUTES,
  SEVERITIES,
  type AuditResult,
  type KeyRoute,
  type Measurement,
  type Severity,
  type SeverityCounts,
} from "./types";

const COVERAGE_SUMMARY = "coverage/coverage-summary.json";
const BUNDLE_STATS = ".next/diagnostics/route-bundle-stats.json";

function runOrThrow(args: string[], env: NodeJS.ProcessEnv = startEnv) {
  const { status } = spawnSync("pnpm", args, { stdio: "inherit", env });
  if (status !== 0) {
    throw new Error(`"pnpm ${args.join(" ")}" failed (exit code ${status}).`);
  }
}

export function collectMeta(): Measurement["meta"] {
  return {
    sha: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    recordedAt: new Date().toISOString(),
    node: process.version,
    os: `${os.platform()} ${os.release()}`,
    cpu: os.cpus()[0]?.model ?? "unknown",
    ciRunId: null,
  };
}

export function hasUncommittedChanges() {
  return execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" }).trim() !== "";
}

// The CI run that proves both suites were green on this commit.
export function findGreenCiRun(sha: string): string | null {
  const { status, stdout } = spawnSync(
    "gh",
    ["run", "list", "--commit", sha, "--workflow", "CI", "--json", "databaseId,conclusion"],
    { encoding: "utf8" },
  );
  if (status !== 0) {
    return null;
  }
  const runs = JSON.parse(stdout) as { databaseId: number; conclusion: string }[];
  const green = runs.find((run) => run.conclusion === "success");
  return green ? String(green.databaseId) : null;
}

export function collectCoverage(): Measurement["coverage"] {
  // Removed first, so a run that writes nothing can't pass off old numbers.
  rmSync(COVERAGE_SUMMARY, { force: true });
  // Half the workers: at the default, instrumented jsdom tests starve each
  // other on a laptop and a few hit their timeouts. Doesn't change coverage.
  runOrThrow(["test:coverage", "--maxWorkers=50%"]);
  const { total } = JSON.parse(readFileSync(COVERAGE_SUMMARY, "utf8"));
  return Object.fromEntries(
    COVERAGE_KEYS.map((key) => {
      const pct = total?.[key]?.pct;
      if (typeof pct !== "number") {
        throw new Error(`${COVERAGE_SUMMARY} has no "${key}" percentage.`);
      }
      return [key, pct];
    }),
  ) as Measurement["coverage"];
}

type Advisories = Record<string, { severity: string }>;

function readAdvisories(args: string[]): Advisories {
  // Exits non zero whenever it finds something, so the output decides, not
  // the status.
  const { stdout } = spawnSync("pnpm", ["audit", "--json", ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  let advisories: unknown;
  try {
    advisories = JSON.parse(stdout).advisories;
  } catch {
    throw new Error("pnpm audit did not return valid JSON. Is the registry reachable?");
  }
  if (typeof advisories !== "object" || advisories === null) {
    throw new Error("pnpm audit returned no advisories map. Is the registry reachable?");
  }
  return advisories as Advisories;
}

function isCounted(severity: string): severity is Severity {
  return (SEVERITIES as readonly string[]).includes(severity);
}

function countSeverities(advisories: Advisories): SeverityCounts {
  const counts: SeverityCounts = { low: 0, moderate: 0, high: 0, critical: 0 };
  for (const { severity } of Object.values(advisories)) {
    if (isCounted(severity)) {
      counts[severity] += 1;
    }
  }
  return counts;
}

export function collectAudit(): AuditResult {
  const prod = readAdvisories(["--prod"]);
  const all = readAdvisories([]);
  const prodSeverities: Record<string, Severity> = {};
  for (const [id, { severity }] of Object.entries(prod)) {
    if (isCounted(severity)) {
      prodSeverities[id] = severity;
    }
  }
  return {
    audit: {
      prod: { ...countSeverities(prod), ids: Object.keys(prodSeverities).sort() },
      all: countSeverities(all),
    },
    prodSeverities,
  };
}

export function build() {
  // Undocumented Next output that not every build rewrites. Deleted first,
  // so a Next release that stops writing it fails loudly below.
  rmSync(BUNDLE_STATS, { force: true });
  runOrThrow(["build"], { ...process.env, ...serverEnv });
}

type RouteStats = { route: string; firstLoadChunkPaths: string[] };

function isRouteStats(entry: unknown): entry is RouteStats {
  const { route, firstLoadChunkPaths } = (entry ?? {}) as Partial<RouteStats>;
  return (
    typeof route === "string" &&
    Array.isArray(firstLoadChunkPaths) &&
    firstLoadChunkPaths.every((path) => typeof path === "string")
  );
}

export function collectBundle(statsPath = BUNDLE_STATS): Measurement["bundle"] {
  if (!existsSync(statsPath)) {
    throw new Error(`${statsPath} is missing. Did this Next version stop writing it?`);
  }
  let stats: unknown;
  try {
    stats = JSON.parse(readFileSync(statsPath, "utf8"));
  } catch {
    throw new Error(`${statsPath} is not valid JSON.`);
  }
  if (!Array.isArray(stats) || !stats.every(isRouteStats)) {
    throw new Error(`${statsPath} is not an array of { route, firstLoadChunkPaths } entries.`);
  }

  const sizes = new Map<string, number>();
  const sizeOf = (path: string, route: string) => {
    let size = sizes.get(path);
    if (size === undefined) {
      if (!existsSync(path)) {
        throw new Error(`${statsPath} lists ${path} for ${route}, but that file does not exist.`);
      }
      size = gzipSync(readFileSync(path), { level: 9 }).length;
      sizes.set(path, size);
    }
    return size;
  };

  // Sized for every route, not just the key ones: the total covers the union.
  const perRoute = new Map(
    stats.map(({ route, firstLoadChunkPaths }) => [
      route,
      [...new Set(firstLoadChunkPaths)].reduce((sum, path) => sum + sizeOf(path, route), 0),
    ]),
  );

  const routes = {} as Record<KeyRoute, number>;
  for (const route of KEY_ROUTES) {
    const size = perRoute.get(route);
    if (!size) {
      throw new Error(`${statsPath} has no first load JS for the key route ${route}.`);
    }
    routes[route] = size;
  }
  return { routes, totalGzipBytes: [...sizes.values()].reduce((sum, size) => sum + size, 0) };
}
