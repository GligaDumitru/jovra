import { expect, test } from "@playwright/test";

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
  await expect(tabBar).toBeHidden();
});

test("the Account tab navigates to the account page", async ({ page }) => {
  await page.goto("/dashboard");
  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Account" })
    .click();
  await expect(page).toHaveURL("/account");
  await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
});

test("the + New action creates a resume via the same flow as the dashboard's own New resume button, and navigates into it", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("button", { name: "New resume" })
    .click();
  await expect(page).toHaveURL(/\/builder\/[a-f0-9]{24}/, { timeout: 10_000 });
});
