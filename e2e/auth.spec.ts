import { expect, test } from "@playwright/test";

import { E2E_TEST_USER } from "./env";

test("a new visitor can register and is told to verify their email", async ({ page }) => {
  const uniqueEmail = `e2e-register-${Date.now()}@jovra.test`;

  await page.goto("/register");
  await page.getByLabel("Name").fill("New E2E User");
  await page.getByLabel("Email").fill(uniqueEmail);
  await page.getByLabel("Password").fill("RegisterPassw0rd!");
  await page.getByRole("button", { name: "Create account" }).click();

  // One outcome in both environments now. This used to branch on CI:
  // registration called Resend for real, succeeding locally on .env.local's
  // key and failing on CI's placeholder, so the test asserted whichever the
  // configured key produced. The suite now runs with EMAIL_TRANSPORT=noop
  // (playwright.config.ts), so no send is attempted anywhere and the happy
  // path is the only path — which is the one worth asserting.
  await expect(page).toHaveURL(/\/login\?registered=1/, { timeout: 15_000 });
  await expect(page.getByText("Account created. Check your email")).toBeVisible();
});

test("the seeded verified user can log in and log out", async ({ page }) => {
  // The email/password wizard (login-wizard.tsx, see e2e/passwordless-login
  // .spec.ts for its own dedicated coverage) — go through the email step
  // and choose "Use password instead" before the Password field exists.
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_TEST_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_TEST_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL("/");
  // The avatar dropdown is the one signed-in affordance on every page now,
  // the marketing homepage included. It used to be a plain "Account" link
  // out here that you followed to /dashboard before the dropdown existed;
  // that branch is gone, so the menu opens directly from where we land.
  // (/dashboard keeps its own coverage in dashboard.spec.ts.)
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByText(E2E_TEST_USER.name)).toBeVisible();
  await page.getByRole("menuitem", { name: "Log out" }).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
});

test("an unregistered login attempt is rejected with a friendly error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody-e2e@jovra.test");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill("WrongPassword1!");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByText("Invalid email or password")).toBeVisible();
  await expect(page).toHaveURL("/login");
});
