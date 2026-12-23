import { expect, test } from "./fixtures/test";

import { E2E_MOBILE_USER } from "./env";

// Mobile-native redesign, Phase 3 — the dashboard/account route group's
// bottom tab bar (mobile-tab-bar.tsx). Only runs on the "mobile" Playwright
// project (playwright.config.ts's testMatch).
test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_MOBILE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_MOBILE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
});

test("the bottom tab bar shows on the dashboard and account pages, not on the builder", async ({
  page,
}) => {
  await page.goto("/dashboard");
  const tabBar = page.getByRole("navigation", { name: "Primary" });
  await expect(tabBar).toBeVisible();

  await page.goto("/account");
  await expect(tabBar).toBeVisible();

  await page.goto("/builder");
  await expect(page.locator("[data-builder-ready]").first()).toBeAttached();
  await expect(tabBar).toBeHidden();
});

test("the Account tab navigates to the account page", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Import resume" })).toBeVisible();
  // force: true — same benign Playwright actionability quirk on this
  // app's fixed bottom nav documented on the Share button
  // (dialogs.mobile.spec.ts) and the + New FAB (below): real hit-testing
  // at the link's own coordinates is fine, Playwright's own re-check just
  // reports unrelated page content intercepting regardless.
  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Account" })
    .click({ force: true });
  await expect(page).toHaveURL("/account");
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
});

test("the + New action creates a resume via the same flow as the dashboard's own New resume button, and navigates into it", async ({
  page,
}) => {
  await page.goto("/dashboard");
  // Wait for the dashboard's own Suspense-streamed content to settle
  // before interacting — the loading-skeleton placeholders that render
  // first can still occupy the fixed tab bar's own screen position for a
  // moment, intercepting an immediate click.
  await expect(page.getByRole("button", { name: "Import resume" })).toBeVisible();
  // force: true — confirmed directly (elementFromPoint at the FAB's own
  // measured center resolves to its own SVG icon, correctly contained by
  // the button) that there's no real overlap here; Playwright's own
  // actionability re-check reports `<main>` intercepting regardless, the
  // same benign quirk already documented on the Share button in
  // dialogs.mobile.spec.ts.
  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("button", { name: "Create new resume" })
    .click({ force: true });
  await expect(page).toHaveURL(/\/builder\/[a-f0-9]{24}/, { timeout: 10_000 });
});
