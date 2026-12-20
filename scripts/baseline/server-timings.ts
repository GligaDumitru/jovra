import { performance } from "node:perf_hooks";

import puppeteer, { type HTTPRequest, type KeyInput, type Page } from "puppeteer";

import { E2E_BASE_URL } from "../../e2e/env";
import { signIn } from "./lighthouse";
import {
  SERVER_EXPORTS,
  SERVER_PAGES,
  type Measurement,
  type ServerTiming,
  type ServerTimingKey,
} from "./types";

// Spec 0009, AC-1: 3 discarded warm up runs, then 15 measured ones.
const WARM_UP_RUNS = 3;
const MEASURED_RUNS = 15;
const SAVE_TIMEOUT_MS = 15_000;

// Nearest rank: with 15 samples the median is the 8th and the p90 the 14th.
export function summarize(samples: number[]): ServerTiming {
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = (fraction: number) =>
    sorted[Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)];
  return { medianMs: Math.round(rank(0.5)), p90Ms: Math.round(rank(0.9)) };
}

async function timeRuns(label: string, once: () => Promise<number>) {
  for (let run = 0; run < WARM_UP_RUNS; run += 1) {
    await once();
  }
  const samples: number[] = [];
  for (let run = 0; run < MEASURED_RUNS; run += 1) {
    samples.push(await once());
  }
  const timing = summarize(samples);
  console.log(`  ${label}: median ${timing.medianMs} ms, p90 ${timing.p90Ms} ms`);
  return timing;
}

// Request sent to the last byte of the body. Redirects are not followed: a
// lost session sends a page to /login, which would be timed just fine.
async function timeFetch(path: string, cookieHeader: string) {
  const start = performance.now();
  const response = await fetch(`${E2E_BASE_URL}${path}`, {
    headers: { cookie: cookieHeader },
    redirect: "manual",
  });
  await response.arrayBuffer();
  const elapsed = performance.now() - start;
  if (response.status !== 200) {
    throw new Error(`${path} answered ${response.status}, expected 200.`);
  }
  return elapsed;
}

const isSave = (request: HTTPRequest) =>
  request.method() === "POST" && Boolean(request.headers()["next-action"]);

// One section save: the time from the Server Action request leaving the
// page to its response finishing, proxy included. The 800 ms autosave
// debounce comes before the request, so it is not counted.
export async function timeSave(page: Page, keys: KeyInput[]) {
  const done = new Promise<number>((resolve, reject) => {
    let start: number | null = null;
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`No autosave finished within ${SAVE_TIMEOUT_MS / 1000} seconds.`));
    }, SAVE_TIMEOUT_MS);
    const onRequest = (request: HTTPRequest) => {
      if (isSave(request)) {
        start = performance.now();
      }
    };
    const onEnd = (request: HTTPRequest) => {
      if (!isSave(request) || start === null) {
        return;
      }
      const elapsed = performance.now() - start;
      cleanup();
      const status = request.response()?.status();
      if (status === 200) {
        resolve(elapsed);
      } else {
        reject(new Error(`The autosave answered ${status ?? "nothing"}, expected 200.`));
      }
    };
    const cleanup = () => {
      clearTimeout(timer);
      page.off("request", onRequest);
      page.off("requestfinished", onEnd);
      page.off("requestfailed", onEnd);
    };
    page.on("request", onRequest);
    page.on("requestfinished", onEnd);
    page.on("requestfailed", onEnd);
  });
  for (const key of keys) {
    await page.keyboard.press(key);
  }
  return done;
}

async function openFullName(page: Page) {
  await page.goto(`${E2E_BASE_URL}${SERVER_PAGES["/builder/[resumeId]"]}`, {
    waitUntil: "networkidle0",
  });
  const field = await page.waitForSelector("#fullName", { visible: true });
  if (!field) {
    throw new Error("The builder has no Full name field.");
  }
  await field.click();
  await page.keyboard.press("End");
  return field.evaluate((input) => (input as HTMLInputElement).value);
}

// useAutosave skips a value equal to the one the page loaded with, so the
// timed saves never go back to the seeded name: "x" once, then "y" and
// Backspace in turn. A reload and one last, untimed save restore it.
async function timeAutosave(page: Page) {
  const original = await openFullName(page);

  let saves = 0;
  const timing = await timeRuns("autosave", () => {
    saves += 1;
    const key: KeyInput = saves === 1 ? "x" : saves % 2 === 0 ? "y" : "Backspace";
    return timeSave(page, [key]);
  });

  const edited = await openFullName(page);
  const extra = edited.length - original.length;
  if (extra > 0) {
    await timeSave(page, Array<KeyInput>(extra).fill("Backspace"));
  }
  const restored = await openFullName(page);
  if (restored !== original) {
    throw new Error(`The Full name field ended as "${restored}", expected "${original}".`);
  }
  return timing;
}

// Runs after Lighthouse, so the pages it scores still show the seed as is.
// Exports and saves write to the visual user's resume (export date, the
// same name saved back), and the next global setup replaces it anyway.
export async function collectServerTimings(): Promise<Measurement["server"]> {
  const browser = await puppeteer.launch();
  try {
    await browser.setCookie({ name: "locale", value: "en", domain: "localhost", path: "/" });
    const page = await browser.newPage();
    await signIn(page);
    const cookieHeader = (await browser.cookies())
      .map((cookie) => `${cookie.name}=${cookie.value}`)
      .join("; ");

    const results = {} as Record<ServerTimingKey, ServerTiming>;
    for (const [key, path] of Object.entries(SERVER_PAGES)) {
      results[key as ServerTimingKey] = await timeRuns(key, () => timeFetch(path, cookieHeader));
    }
    for (const [key, path] of Object.entries(SERVER_EXPORTS)) {
      results[key as ServerTimingKey] = await timeRuns(key, () => timeFetch(path, cookieHeader));
    }
    results.autosave = await timeAutosave(page);
    return results;
  } finally {
    await browser.close();
  }
}
