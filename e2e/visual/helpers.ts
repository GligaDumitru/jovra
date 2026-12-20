import { expect, type Page } from "@playwright/test";

import { expectLiveEditors } from "../fixtures/editor";

const FROZEN_TIME = new Date("2026-02-01T12:00:00Z");

// Goes to a page in a state worth taking a picture of: fixed clock, web
// fonts in, nothing left to load. `liveEditors`: also wait until every
// description has swapped its read only stand in for the live editor.
export async function openForScreenshot(page: Page, path: string, { liveEditors = false } = {}) {
  await page.clock.install({ time: FROZEN_TIME });
  const response = await page.goto(path, { waitUntil: "networkidle" });
  // An error page is perfectly stable too, and would make a fine reference.
  expect(response?.ok(), `${path} answered ${response?.status()}`).toBe(true);
  await expect(page).toHaveURL(path);
  await page.evaluate(() => document.fonts.ready);
  if (liveEditors) {
    await expectLiveEditors(page);
  }
}

export async function expectScreenshot(page: Page, name: string, { fullPage = false } = {}) {
  await expect(page).toHaveScreenshot(`${name}.png`, {
    animations: "disabled",
    caret: "hide",
    scale: "css",
    maxDiffPixels: 0,
    fullPage,
  });
}
