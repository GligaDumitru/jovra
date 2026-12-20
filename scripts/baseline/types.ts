import { E2E_VISUAL_SHARE_ID, VISUAL_RESUME_IDS } from "../../e2e/env";

// 2 added the server block (spec 0009, AC-1), 3 the typing block (spec 0010,
// AC-1). A version 2 file still loads: compare shows its typing rows as
// "no baseline".
export const SCHEMA_VERSION = 3;
export const READABLE_SCHEMA_VERSIONS = [2, 3];

export const BASELINE_JSON = "docs/audit/baseline.json";
export const BASELINE_MD = "docs/audit/baseline.md";
// Git ignored: raw Lighthouse reports and the last compare result.
export const WORK_DIR = ".baseline";

// Spelled exactly as Next writes them in route-bundle-stats.json.
export const KEY_ROUTES = [
  "/",
  "/dashboard",
  "/builder/[resumeId]",
  "/r/[shareId]",
  "/print/resume",
] as const;
export type KeyRoute = (typeof KEY_ROUTES)[number];

// The print page is missing on purpose: Puppeteer reads it, not a person.
export const LIGHTHOUSE_PAGES = {
  "/": "/",
  "/dashboard": "/dashboard",
  "/builder/[resumeId]": `/builder/${VISUAL_RESUME_IDS.minimal}`,
  "/r/[shareId]": `/r/${E2E_VISUAL_SHARE_ID}`,
} as const;
export type LighthousePage = keyof typeof LIGHTHOUSE_PAGES;

// Server timings (spec 0009, AC-1). Pages are timed to the last byte of the
// streamed HTML: the first byte is only the static shell.
export const SERVER_PAGES = {
  "/dashboard": "/dashboard",
  "/builder/[resumeId]": `/builder/${VISUAL_RESUME_IDS.minimal}`,
  "/r/[shareId]": `/r/${E2E_VISUAL_SHARE_ID}`,
} as const;
export type ServerPage = keyof typeof SERVER_PAGES;

export const SERVER_EXPORTS = {
  "PDF export": `/api/resumes/export?resumeId=${VISUAL_RESUME_IDS.minimal}`,
  "DOCX export": `/api/resumes/export-docx?resumeId=${VISUAL_RESUME_IDS.minimal}`,
} as const;
export type ServerExport = keyof typeof SERVER_EXPORTS;

export const SERVER_TIMING_KEYS = [
  ...(Object.keys(SERVER_PAGES) as ServerPage[]),
  ...(Object.keys(SERVER_EXPORTS) as ServerExport[]),
  "autosave",
] as const;
export type ServerTimingKey = (typeof SERVER_TIMING_KEYS)[number];

export type ServerTiming = { medianMs: number; p90Ms: number };

// Spec 0010, AC-1: the two builder fields the typing run types into.
export const TYPING_FIELDS = {
  "full name": "#fullName",
  "employment description": "#employment-0-description",
} as const;
export type TypingField = keyof typeof TYPING_FIELDS;
export const TYPING_WARM_UP_KEYS = 10;
export const TYPING_MEASURED_KEYS = 40;

// Key to idle per key (spec 0010, AC-1). measuredKeys: how many keys had a
// keydown entry or a long task; the rest count as the 16 ms floor. maxMs is
// the slowest key, shown for reference and never judged by compare.
export type TypingTiming = ServerTiming & { maxMs: number; measuredKeys: number };

export const COVERAGE_KEYS = ["lines", "statements", "functions", "branches"] as const;
export const SEVERITIES = ["low", "moderate", "high", "critical"] as const;
export type Severity = (typeof SEVERITIES)[number];
export type SeverityCounts = Record<Severity, number>;

export type LighthouseMetrics = {
  score: number;
  lcpMs: number;
  tbtMs: number;
  cls: number;
  fcpMs: number;
  scriptBytes: number;
};

export type Tolerances = {
  coverageDropPoints: number;
  bundleIncreasePercent: number;
  lighthouseScoreDropPoints: number;
  lcpIncreasePercent: number;
  serverIncreasePercent: number;
  // Missing from a version 2 file; compare then uses the default below.
  typingIncreasePercent?: number;
};

// Spec 0010, AC-2: also used when a version 2 file has no typing tolerance.
export const DEFAULT_TYPING_INCREASE_PERCENT = 15;

export const TOLERANCES: Tolerances = {
  coverageDropPoints: 0.05,
  bundleIncreasePercent: 2,
  lighthouseScoreDropPoints: 5,
  lcpIncreasePercent: 15,
  serverIncreasePercent: 15,
  typingIncreasePercent: DEFAULT_TYPING_INCREASE_PERCENT,
};

export type Measurement = {
  meta: {
    sha: string;
    recordedAt: string;
    node: string;
    os: string;
    cpu: string;
    ciRunId: string | null;
  };
  coverage: Record<(typeof COVERAGE_KEYS)[number], number>;
  audit: {
    // The ids let a compare tell a new advisory from a known one.
    prod: SeverityCounts & { ids: string[] };
    all: SeverityCounts;
  };
  bundle: { routes: Record<KeyRoute, number>; totalGzipBytes: number };
  lighthouse: Record<LighthousePage, LighthouseMetrics>;
  server: Record<ServerTimingKey, ServerTiming>;
  // Optional: a version 2 baseline has none.
  typing?: Record<TypingField, TypingTiming>;
};

export type Baseline = Measurement & { schemaVersion: number; tolerances: Tolerances };

// Severities for the current advisories only: the baseline file stores ids,
// and compare needs the severity of the ones that are not in it.
export type AuditResult = {
  audit: Measurement["audit"];
  prodSeverities: Record<string, Severity>;
};
