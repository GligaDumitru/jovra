import { expect, test } from "@playwright/test";

import { E2E_TEST_USER } from "./env";

test("a new visitor can register and is told to verify their email", async ({ page }) => {
  const uniqueEmail = `e2e-register-${Date.now()}@jovra.test`;

  await page.goto("/register");
  await page.getByLabel("Name").fill("New E2E User");
  await page.getByLabel("Email").fill(uniqueEmail);
  await page.getByLabel("Password").fill("RegisterPassw0rd!");
  await page.getByRole("button", { name: "Create account" }).click();

  // Registration calls out to Resend for real. Locally, .env.local's real
  // key lets it succeed. CI runs with a placeholder key (no real email
  // provider needed just to prove the request pipeline works end to end),
  // so Resend genuinely rejects it and registerUser rolls the account back
  // — assert whichever outcome the configured key actually produces, rather
  // than requiring CI to hold a real, working third-party API key.
  if (process.env.CI) {
    await expect(page.getByText("We couldn't send the verification email")).toBeVisible({
      timeout: 15_000,
    });
  } else {
    await expect(page).toHaveURL(/\/login\?registered=1/, { timeout: 15_000 });
    await expect(page.getByText("Account created. Check your email")).toBeVisible();
  }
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
  // The header shows a single "Account" button outside the app shell
  // (dashboard/account) — the user's name/avatar/Log out all live behind
  // it once there, not directly on every page.
  await page.getByRole("link", { name: "Account" }).click();
  await expect(page).toHaveURL("/dashboard");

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
