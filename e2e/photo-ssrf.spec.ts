import { expect, test } from "@playwright/test";

import { E2E_HOSTILE_PHOTO_URL, E2E_PHOTO_SHARE_ID, E2E_PHOTO_USER } from "./env";

// A resume photo URL used to be writable by the ordinary personal-details
// autosave, which accepted any `z.url()`. The PDF export renders the photo
// through Puppeteer, so a crafted URL there became a server-side fetch the
// attacker chose, with the response rendered into a PDF they downloaded.
//
// The fix has three layers: the schema only accepts a Vercel Blob URL in
// the shape uploadPhotoAction produces, the autosave action drops the
// field entirely, and every render surface resolves through
// resolvePersonalDetails, which nulls a photo it did not issue. These
// specs cover the last layer against a document seeded with exactly the
// value a pre-fix write would have left behind (global-setup.ts).

const hostileHost = new URL(E2E_HOSTILE_PHOTO_URL).host;

test("a stored photo URL we never issued is not rendered on the public share page", async ({
  browser,
}) => {
  // Signed-out context: the share page is the surface a victim's resume is
  // most likely to be viewed through.
  const context = await browser.newContext();
  const page = await context.newPage();

  const attempted: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(hostileHost)) {
      attempted.push(request.url());
    }
  });

  await page.goto(`/r/${E2E_PHOTO_SHARE_ID}`);
  await expect(page.getByRole("heading", { name: "E2E Photo User" })).toBeVisible();

  // The page rendered, so the guard did not simply break the document.
  await expect(page.locator(`img[src*="${hostileHost}"]`)).toHaveCount(0);
  expect(attempted).toEqual([]);

  await context.close();
});

test("the same resume renders its initials fallback instead of the rejected photo", async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.goto(`/r/${E2E_PHOTO_SHARE_ID}`);
  await expect(page.getByRole("heading", { name: "E2E Photo User" })).toBeVisible();

  // Dropping the photo must fall through to the avatar's initials, not
  // leave an empty or broken image slot.
  await expect(page.locator(".avatar")).toContainText("EU");

  await context.close();
});

// The export's headless browser now refuses every request outside this
// app's own origin and the blob store (lib/pdf/allowed-render-request.ts).
// This account's resume still carries a hostile photo URL pointing at a
// dead local port, which is the shape that would previously have stalled
// `networkidle0` until the navigation timed out.
test("exporting a resume carrying a hostile photo URL still returns a PDF, promptly", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_PHOTO_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_PHOTO_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");

  const startedAt = Date.now();
  const response = await page.request.get("/api/resumes/export");
  const elapsed = Date.now() - startedAt;

  expect(response.status()).toBe(200);
  const body = await response.body();
  expect(body.subarray(0, 5).toString("ascii")).toBe("%PDF-");

  // Comfortably under render-pdf.ts's 20s navigation timeout: the blocked
  // request is aborted outright, so the page reaches network-idle instead
  // of waiting out a connection to a host that will never answer.
  expect(elapsed).toBeLessThan(15_000);
});
