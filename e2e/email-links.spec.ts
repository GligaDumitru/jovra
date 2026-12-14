import { expect, type Page, test } from "@playwright/test";

import { E2E_RESET_TOKEN, E2E_RESET_USER, E2E_VERIFY_TOKEN, E2E_VERIFY_USER } from "./env";

// The links mailed for a new account and for a forgotten password, opened
// with tokens seeded by global-setup.ts since there is no inbox to read.

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("a verification link verifies on a press, not on opening, and only once", async ({ page }) => {
  const { email, password } = E2E_VERIFY_USER;

  // Through the old address, which links already sent still use.
  await page.goto(`/api/auth/verify-email?token=${E2E_VERIFY_TOKEN}`);
  await expect(page.getByRole("button", { name: "Confirm my email" })).toBeVisible();
  await expect(page).toHaveURL("/verify-email");

  // Opening it changed nothing. The wizard's email step would mail a magic
  // link, which verifies too, but nobody opens that one here.
  await signIn(page, email, password);
  await expect(page.getByText("Invalid email or password")).toBeVisible();

  await page.goto(`/verify-email?token=${E2E_VERIFY_TOKEN}`);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page).toHaveURL("/login?verified=1");
  await expect(page.getByText("Email verified.")).toBeVisible();

  await signIn(page, email, password);
  await expect(page).toHaveURL("/");

  await page.goto(`/verify-email?token=${E2E_VERIFY_TOKEN}`);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page.getByText("That verification link is invalid or expired.")).toBeVisible();
});

test("reloading the verify page asks for the link again", async ({ page }) => {
  await page.goto("/verify-email?token=not-a-real-token");
  await expect(page).toHaveURL("/verify-email");
  await page.reload();
  await expect(page.getByText("That link is missing its verification code.")).toBeVisible();
});

test("a reset changes the password, ends other sessions, and works once", async ({
  page,
  browser,
}) => {
  const { email, password } = E2E_RESET_USER;
  const newPassword = "An0therPassw0rd!";

  const otherDevice = await (await browser.newContext()).newPage();
  await signIn(otherDevice, email, password);
  await expect(otherDevice).toHaveURL("/");

  await page.goto(`/reset-password?token=${E2E_RESET_TOKEN}`);
  await expect(page).toHaveURL("/reset-password");
  await page.getByLabel("New password").fill("é".repeat(37));
  await page.getByRole("button", { name: "Reset password" }).click();
  await expect(page.getByText("Password is too long.")).toBeVisible();

  await page.getByLabel("New password").fill(newPassword);
  await page.getByRole("button", { name: "Reset password" }).click();
  await expect(page).toHaveURL("/login?reset=1");

  await otherDevice.goto("/dashboard");
  await expect(otherDevice).toHaveURL(/\/login/);

  await page.goto(`/reset-password?token=${E2E_RESET_TOKEN}`);
  await page.getByLabel("New password").fill("YetAn0therPassw0rd!");
  await page.getByRole("button", { name: "Reset password" }).click();
  await expect(page.getByText("Invalid or expired reset link.")).toBeVisible();

  await signIn(page, email, newPassword);
  await expect(page).toHaveURL("/");
});
