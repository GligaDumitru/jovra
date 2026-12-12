import { expect, test } from "@playwright/test";

import { E2E_TEST_USER } from "./env";

test("an anonymous visitor can complete the onboarding wizard and lands signed in", async ({
  page,
}) => {
  const uniqueEmail = `e2e-onboarding-${Date.now()}@jovra.test`;

  await page.goto("/builder/new");
  // Not the default template: creating a resume with a newer one used to
  // fail at the database step.
  await page.getByRole("button", { name: "Milan" }).click();

  await expect(page.getByRole("heading", { name: "Connect your social profile" })).toBeVisible();
  await page.getByRole("button", { name: "Skip" }).click();

  await expect(page.getByRole("heading", { name: "Add your name" })).toBeVisible();
  await page.getByLabel("First Name").fill("Onboarding");
  await page.getByLabel("Last Name").fill("Tester");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Supply contact information" })).toBeVisible();
  await page.getByLabel("Email").fill(uniqueEmail);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page).toHaveURL(/\/builder\/[a-f0-9]+$/, { timeout: 15_000 });
  // The builder shows the avatar navbar (not the marketing homepage's
  // plain "Account" button) — the new name only appears inside its
  // dropdown, not directly on the page.
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
});

test("an email that already has an account shows the collision message instead of navigating", async ({
  page,
}) => {
  await page.goto("/builder/new");
  await page.getByRole("button", { name: "Minimal" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByLabel("First Name").fill("Existing");
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByLabel("Email").fill(E2E_TEST_USER.email);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(
    page.getByText("A user with the email address provided already exists!"),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/builder\/new/);
});
