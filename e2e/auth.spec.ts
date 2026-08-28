import { expect, test } from "@playwright/test";

import { E2E_TEST_USER } from "./env";

test("a new visitor can register and is told to verify their email", async ({ page }) => {
  const uniqueEmail = `e2e-register-${Date.now()}@jovra.test`;

  await page.goto("/register");
  await page.getByLabel("Name").fill("New E2E User");
  await page.getByLabel("Email").fill(uniqueEmail);
  await page.getByLabel("Password").fill("RegisterPassw0rd!");
  await page.getByRole("button", { name: "Create account" }).click();

  // Registration calls out to Resend for real (even with a placeholder key,
  // the API round-trip to reject it still happens) — generous timeout since
  // this depends on external network conditions, not app performance.
  await expect(page).toHaveURL(/\/login\?registered=1/, { timeout: 15_000 });
  await expect(page.getByText("Account created. Check your email")).toBeVisible();
});

test("the seeded verified user can log in and log out", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_TEST_USER.email);
  await page.getByLabel("Password").fill(E2E_TEST_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: E2E_TEST_USER.name })).toBeVisible();

  await page.getByRole("button", { name: "Log out" }).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
});

test("an unregistered login attempt is rejected with a friendly error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("nobody-e2e@jovra.test");
  await page.getByLabel("Password").fill("WrongPassword1!");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByText("Invalid email or password")).toBeVisible();
  await expect(page).toHaveURL("/login");
});
