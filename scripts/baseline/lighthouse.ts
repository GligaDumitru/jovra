import { existsSync, mkdirSync, writeFileSync } from "node:fs";

import lighthouse from "lighthouse";
import puppeteer, { type Browser, type Page } from "puppeteer";

import { E2E_BASE_URL, E2E_VISUAL_USER } from "../../e2e/env";
import {
  LIGHTHOUSE_PAGES,
  WORK_DIR,
  type LighthouseMetrics,
  type LighthousePage,
  type Measurement,
} from "./types";

const RUNS_PER_PAGE = 5;

export async function assertChromeInstalled() {
  if (!existsSync(await puppeteer.executablePath())) {
    throw new Error(
      'Puppeteer\'s Chrome is not installed. Run "pnpm exec puppeteer browsers install chrome".',
    );
  }
}

// The same wizard steps as e2e/auth.spec.ts. Puppeteer matches a button's
// whole accessible name, where Playwright accepts part of it.
export async function signIn(page: Page) {
  const clickButton = (name: string) =>
    page.locator(`::-p-aria([name="${name}"][role="button"])`).click();

  await page.goto(`${E2E_BASE_URL}/login`, { waitUntil: "networkidle0" });
  await page.locator("input[type=email]").fill(E2E_VISUAL_USER.email);
  await clickButton("Next");
  await clickButton("Didn't receive a link? Use password instead");
  await page.locator("input[type=password]").fill(E2E_VISUAL_USER.password);
  await clickButton("Sign in");
  await page.waitForFunction(() => window.location.pathname === "/");
}

async function runOnce(port: number, path: string) {
  const url = `${E2E_BASE_URL}${path}`;
  const result = await lighthouse(url, {
    port,
    output: "json",
    logLevel: "error",
    onlyCategories: ["performance"],
    // Don't add disableStorageReset to protect the session: it also keeps
    // the HTTP cache, and every page then loads its scripts for free. The
    // default reset clears the cache and leaves cookies alone.
  });
  const lhr = result?.lhr;
  if (!lhr || lhr.runtimeError) {
    throw new Error(`Lighthouse failed on ${path}: ${lhr?.runtimeError?.message ?? "no result"}`);
  }
  // A lost session redirects to /login, which would be measured just fine.
  if (lhr.finalDisplayedUrl !== url) {
    throw new Error(`Lighthouse asked for ${path} but ended up on ${lhr.finalDisplayedUrl}.`);
  }
  return lhr;
}

type Report = Awaited<ReturnType<typeof runOnce>>;

function toMetrics(report: Report): LighthouseMetrics {
  const numeric = (id: string) => {
    const value = report.audits[id]?.numericValue;
    if (typeof value !== "number") {
      throw new Error(`The Lighthouse report has no value for "${id}".`);
    }
    return value;
  };
  const details = report.audits["resource-summary"]?.details;
  const items = details && "items" in details && Array.isArray(details.items) ? details.items : [];
  const scripts = items.find((item) => item.resourceType === "script");
  if (typeof scripts?.transferSize !== "number") {
    throw new Error("The Lighthouse report has no script transfer size.");
  }
  return {
    score: scoreOf(report),
    lcpMs: Math.round(numeric("largest-contentful-paint")),
    tbtMs: Math.round(numeric("total-blocking-time")),
    cls: Number(numeric("cumulative-layout-shift").toFixed(4)),
    fcpMs: Math.round(numeric("first-contentful-paint")),
    scriptBytes: scripts.transferSize,
  };
}

function scoreOf(report: Report) {
  const score = report.categories.performance?.score;
  if (typeof score !== "number") {
    throw new Error("The Lighthouse report has no performance score.");
  }
  return Math.round(score * 100);
}

// Every metric comes from the one run with the median score, so the numbers
// describe a page load that really happened.
async function measurePage(port: number, page: LighthousePage): Promise<LighthouseMetrics> {
  const path = LIGHTHOUSE_PAGES[page];
  const reports: Report[] = [];
  for (let run = 1; run <= RUNS_PER_PAGE; run += 1) {
    reports.push(await runOnce(port, path));
  }
  reports.sort((a, b) => scoreOf(a) - scoreOf(b));
  const median = reports[Math.floor(reports.length / 2)];
  const metrics = toMetrics(median);

  const fileName = page.replace(/[^a-z]+/gi, "-").replace(/^-|-$/g, "") || "home";
  mkdirSync(WORK_DIR, { recursive: true });
  writeFileSync(`${WORK_DIR}/lighthouse-${fileName}.json`, JSON.stringify(median));
  console.log(
    `  ${page}: score ${metrics.score}, LCP ${metrics.lcpMs} ms (scores ${reports.map(scoreOf).join(", ")})`,
  );
  return metrics;
}

// `isSuspect` lets compare ask for one fresh set on a page that looks worse.
// That set replaces the first, so a single noisy moment isn't reported.
export async function collectLighthouse(
  isSuspect: (page: LighthousePage, metrics: LighthouseMetrics) => boolean = () => false,
): Promise<Measurement["lighthouse"]> {
  const browser: Browser = await puppeteer.launch();
  try {
    await browser.setCookie({ name: "locale", value: "en", domain: "localhost", path: "/" });
    const page = await browser.newPage();
    await signIn(page);
    await page.close();

    const port = Number(new URL(browser.wsEndpoint()).port);
    const results = {} as Measurement["lighthouse"];
    for (const key of Object.keys(LIGHTHOUSE_PAGES) as LighthousePage[]) {
      results[key] = await measurePage(port, key);
      if (isSuspect(key, results[key])) {
        console.log(`  ${key} is beyond tolerance, measuring once more`);
        results[key] = await measurePage(port, key);
      }
    }
    return results;
  } finally {
    await browser.close();
  }
}
