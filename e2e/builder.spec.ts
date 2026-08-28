import { expect, test } from "@playwright/test";

import { E2E_BUILDER_USER } from "./env";

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_BUILDER_USER.email);
  await page.getByLabel("Password").fill(E2E_BUILDER_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");
});

test("editing personal details updates the live preview immediately", async ({ page }) => {
  await page.getByLabel("Full name").fill("Ada Lovelace");
  await page.getByLabel("Headline").fill("Analytical Engine Enthusiast");

  await expect(page.getByRole("heading", { name: "Ada Lovelace" })).toBeVisible();
});

test("adding a position with 'currently working here' disables the end date", async ({ page }) => {
  await page.getByRole("button", { name: "Add position" }).click();

  await page.getByLabel("Company").fill("Acme Corp");
  await page.getByLabel("Title").fill("Staff Engineer");
  // getByLabel matches Base UI's Checkbox twice (the visible custom
  // checkbox plus a hidden native input kept for form semantics) — getByRole
  // correctly excludes the aria-hidden one.
  await page.getByRole("checkbox", { name: "Currently working here" }).check();

  await expect(page.getByLabel("End")).toBeDisabled();
  await expect(page.getByText("Staff Engineer · Acme Corp")).toBeVisible();
});

test("adding an education entry updates the live preview", async ({ page }) => {
  await page.getByRole("button", { name: "Add education" }).click();

  await page.getByLabel("School").fill("MIT");
  await page.getByLabel("Degree").fill("BSc Computer Science");

  await expect(page.getByText("BSc Computer Science · MIT")).toBeVisible();
});

test("adding a custom section with an item updates the live preview", async ({ page }) => {
  await page.getByRole("button", { name: "Add custom section" }).click();
  await page.getByPlaceholder("Section title (e.g. Certifications)").fill("Certifications");
  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByPlaceholder("Heading", { exact: true }).fill("AWS Certified");

  // The template renders section headings uppercase via CSS, so match
  // case-insensitively rather than asserting on visual casing.
  await expect(page.getByText(/certifications/i)).toBeVisible();
  await expect(page.getByText("AWS Certified")).toBeVisible();
});
