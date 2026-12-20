import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";

import puppeteer, { type KeyInput, type Page } from "puppeteer";

import { E2E_BASE_URL } from "../../e2e/env";
import { signIn } from "./lighthouse";
import { summarize, timeSave } from "./server-timings";
import {
  TYPING_MEASURED_KEYS as MEASURED_KEYS,
  SERVER_PAGES,
  TYPING_FIELDS,
  TYPING_WARM_UP_KEYS as WARM_UP_KEYS,
  type TypingField,
  type TypingTiming,
} from "./types";

// Spec 0010, AC-1: 4x CPU slowdown, 10 discarded warm up keys, then 40
// measured keys 80 ms apart, read 500 ms after the last one.
const CPU_SLOWDOWN = 4;
const KEY_INTERVAL_MS = 80;
const SETTLE_MS = 500;
// The browser reports no event shorter than this, so a key with no entry
// and no long task counts as this much: a floor, not a measurement.
export const FLOOR_MS = 16;
// An Event Timing entry starts at its event's timeStamp; allow for rounding.
const MATCH_MS = 1;
// Long enough for a debounced autosave (800 ms) already sent to finish
// before the page reloads to check the stored text.
const RESTORE_WAIT_MS = 1500;

// A performance entry as the page records it: an Event Timing keydown entry
// or a long task, both timed from the page's timeOrigin.
export type Span = { startTime: number; duration: number };
export type KeyCost = { ms: number; measured: boolean };

// Spec 0010, AC-1: key to idle. Each key owns the slot from its own
// timeStamp to the next key's (the last one: SETTLE_MS after it). Its cost
// is the latest of the 16 ms floor, the end of its own keydown entry and
// the end of every long task that starts in its slot, minus its timeStamp.
// A long task is charged in full to the slot it starts in, whatever caused
// it; one that started earlier reaches this key only as input delay inside
// its keydown entry.
export function keyToIdle(
  keyTimes: number[],
  keydowns: Span[],
  longTasks: Span[],
  settleMs = SETTLE_MS,
): KeyCost[] {
  const unused = [...keydowns];
  return keyTimes.map((time, key) => {
    const slotEnd = keyTimes[key + 1] ?? time + settleMs;
    const ends: number[] = [];
    const match = unused.findIndex((entry) => Math.abs(entry.startTime - time) <= MATCH_MS);
    if (match !== -1) {
      const [entry] = unused.splice(match, 1);
      ends.push(entry.startTime + entry.duration);
    }
    for (const task of longTasks) {
      if (task.startTime >= time && task.startTime < slotEnd) {
        ends.push(task.startTime + task.duration);
      }
    }
    return {
      ms: Math.max(FLOOR_MS, ...ends.map((end) => end - time)),
      measured: ends.length > 0,
    };
  });
}

// Median and p90 (nearest rank, like the server timings), the slowest key
// for reference, and how many keys had an entry or a long task.
export function typingStats(costs: KeyCost[]): TypingTiming {
  const samples = costs.map((cost) => cost.ms);
  return {
    ...summarize(samples),
    maxMs: Math.round(Math.max(...samples)),
    measuredKeys: costs.filter((cost) => cost.measured).length,
  };
}

type PageLog = { keys: number[]; keydowns: Span[]; longTasks: Span[] };
const LOG = "__baselineTyping";

// Opens the builder fresh, starts the keydown observer, puts the caret at
// the end of the field and returns the field's text.
async function openField(page: Page, field: TypingField) {
  await page.goto(`${E2E_BASE_URL}${SERVER_PAGES["/builder/[resumeId]"]}`, {
    waitUntil: "networkidle0",
  });
  // Both observers are buffered and start before the warm up keys; the
  // capture listener gives every key a start, entry or not.
  await page.evaluate((log) => {
    const record: PageLog = { keys: [], keydowns: [], longTasks: [] };
    (window as unknown as Record<string, PageLog>)[log] = record;
    window.addEventListener("keydown", (event) => record.keys.push(event.timeStamp), {
      capture: true,
    });
    const span = (entry: PerformanceEntry) => ({
      startTime: entry.startTime,
      duration: entry.duration,
    });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === "keydown") {
          record.keydowns.push(span(entry));
        }
      }
    }).observe({ type: "event", durationThreshold: 16, buffered: true } as PerformanceObserverInit);
    new PerformanceObserver((list) => {
      record.longTasks.push(...list.getEntries().map(span));
    }).observe({ type: "longtask", buffered: true });
  }, LOG);

  const selector = TYPING_FIELDS[field];
  // The description is typed into only once the live editor is there,
  // never its read only stand in.
  const live =
    field === "employment description" ? `${selector}[contenteditable="true"]` : selector;
  const element = await page.waitForSelector(live, { visible: true });
  if (!element) {
    throw new Error(`The builder has no ${field} field.`);
  }
  await element.click();
  // A collapsed range at the end works for the input and the editor alike,
  // on every platform (End and Control+End differ between them).
  await element.evaluate((node) => {
    if (node instanceof HTMLInputElement) {
      node.setSelectionRange(node.value.length, node.value.length);
      return;
    }
    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  return readText(page, field);
}

function readText(page: Page, field: TypingField) {
  return page.$eval(TYPING_FIELDS[field], (node) =>
    node instanceof HTMLInputElement ? node.value : (node.textContent ?? ""),
  );
}

// A fixed cadence: each key goes at its own slot, so a slow key does not
// push the rest closer together.
async function pressAtInterval(page: Page, count: number) {
  const start = performance.now();
  for (let key = 0; key < count; key += 1) {
    const wait = start + key * KEY_INTERVAL_MS - performance.now();
    if (wait > 0) {
      await sleep(wait);
    }
    await page.keyboard.press("a");
  }
}

// The typed keys are removed again, and the field must end exactly as the
// seed left it. useAutosave skips a value equal to the loaded one, so if a
// save of the typed text went out midway, the reload shows the extra keys
// and they are deleted again with a real save.
async function restore(page: Page, field: TypingField, original: string) {
  await sleep(RESTORE_WAIT_MS);
  let text = await openField(page, field);
  const extra = text.length - original.length;
  if (extra > 0 && text.startsWith(original)) {
    await timeSave(page, Array<KeyInput>(extra).fill("Backspace"));
    text = await openField(page, field);
  }
  if (text !== original) {
    throw new Error(
      `The ${field} field ended as "${text}", expected "${original}". The next global setup reseeds it.`,
    );
  }
}

async function timeField(page: Page, field: TypingField) {
  const original = await openField(page, field);
  let costs: KeyCost[];
  await page.emulateCPUThrottling(CPU_SLOWDOWN);
  try {
    await pressAtInterval(page, WARM_UP_KEYS + MEASURED_KEYS);
    await sleep(SETTLE_MS);
    const log = await page.evaluate(
      (name) => (window as unknown as Record<string, PageLog>)[name],
      LOG,
    );
    // Only the measured keys are judged; the warm up keys' entries and
    // tasks fall outside every measured slot.
    const keys = log.keys.slice(-MEASURED_KEYS);
    if (log.keys.length !== WARM_UP_KEYS + MEASURED_KEYS) {
      throw new Error(
        `Saw ${log.keys.length} keydown events for ${WARM_UP_KEYS + MEASURED_KEYS} keys in ${field}.`,
      );
    }
    costs = keyToIdle(keys, log.keydowns, log.longTasks);
  } finally {
    await page.emulateCPUThrottling(null);
  }
  for (let key = 0; key < WARM_UP_KEYS + MEASURED_KEYS; key += 1) {
    await page.keyboard.press("Backspace");
  }
  await restore(page, field, original);

  const timing = typingStats(costs);
  console.log(
    `  ${field}: median ${timing.medianMs} ms, p90 ${timing.p90Ms} ms, max ${timing.maxMs} ms, ${timing.measuredKeys}/${MEASURED_KEYS} keys measured`,
  );
  return timing;
}

// Runs after the server timings, on the same seeded visual resume. It
// types and deletes, then checks the stored text is back to the seed.
export async function collectTyping(): Promise<Record<TypingField, TypingTiming>> {
  const browser = await puppeteer.launch();
  try {
    await browser.setCookie({ name: "locale", value: "en", domain: "localhost", path: "/" });
    const page = await browser.newPage();
    await signIn(page);
    const results = {} as Record<TypingField, TypingTiming>;
    for (const field of Object.keys(TYPING_FIELDS) as TypingField[]) {
      results[field] = await timeField(page, field);
    }
    return results;
  } finally {
    await browser.close();
  }
}
