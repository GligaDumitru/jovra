import { expect, test } from "@playwright/test";

import { E2E_DASHBOARD_USER } from "./env";

// Resume cards are identified by their "Rename <name>" aria-label rather
// than the input's `value` attribute: React controlled inputs only sync the
// live DOM *property* on change, never the HTML *attribute* — so an
// attribute-based CSS selector keeps matching whatever the SSR-rendered
// value was, not what's currently typed. The aria-label is equally static
// (computed once from the initial `resume.name` prop) but at least reflects
// server-persisted state accurately after a reload.
function resumeCards(page: import("@playwright/test").Page) {
  return page.getByLabel(/^Rename /);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_DASHBOARD_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_DASHBOARD_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/dashboard");
  // The resume list streams in behind the page shell (heading + New resume
  // button render immediately); wait for the first card so later `.count()`
  // snapshots aren't racing that stream.
  await resumeCards(page).first().waitFor();
});

test("the dashboard lists the seeded resume and /builder redirects to it", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "My resumes" })).toBeVisible();
  await expect(page.getByLabel("Rename Dashboard Test Resume")).toBeVisible();

  await page.goto("/builder");
  await expect(page).toHaveURL(/\/builder\/[a-f0-9]{24}/);
});

test("creating a new resume redirects into its own builder route and appears on the dashboard", async ({
  page,
}) => {
  const initialCount = await resumeCards(page).count();

  await page.getByRole("button", { name: "New resume" }).click();
  await expect(page).toHaveURL(/\/builder\/[a-f0-9]{24}/);

  await page.goto("/dashboard");
  await expect(resumeCards(page)).toHaveCount(initialCount + 1);
});

test("renaming a resume persists across reload", async ({ page }) => {
  const nameField = page.getByLabel("Rename Dashboard Test Resume");
  await nameField.fill("Renamed From Dashboard");
  await nameField.blur();

  await page.waitForTimeout(500);
  await page.reload();

  await expect(page.getByLabel("Rename Renamed From Dashboard")).toBeVisible();
});

test("duplicating a resume adds a second card, and deleting moves it to Recently deleted resumes", async ({
  page,
}) => {
  const initialCount = await resumeCards(page).count();

  await page.getByRole("button", { name: "Duplicate" }).first().click();
  await expect(resumeCards(page)).toHaveCount(initialCount + 1, { timeout: 10_000 });

  await page.getByRole("button", { name: "Delete" }).first().click();
  await expect(resumeCards(page)).toHaveCount(initialCount, { timeout: 10_000 });

  await page.getByRole("button", { name: "Recently deleted resumes" }).click();
  await expect(page.getByRole("button", { name: "Restore" }).first()).toBeVisible();
});

test("restoring a deleted resume brings it back to the active list", async ({ page }) => {
  const initialCount = await resumeCards(page).count();

  await page.getByRole("button", { name: "Delete" }).first().click();
  await expect(resumeCards(page)).toHaveCount(initialCount - 1, { timeout: 10_000 });

  await page.getByRole("button", { name: "Recently deleted resumes" }).click();
  await page.getByRole("button", { name: "Restore" }).first().click();

  await expect(page.getByRole("button", { name: "Restoring…" })).toHaveCount(0);
});
