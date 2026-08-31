import { expect, test } from "@playwright/test";

import { E2E_SHARE_USER } from "./env";

test("enabling sharing produces a working public link, disabling it 404s that link", async ({
  page,
  browser,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_SHARE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_SHARE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");

  // Google-Docs-style redesign (2026-08-30) — sharing settings live behind
  // a compact "Share" trigger button now, not inline in the toolbar.
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("switch", { name: "Sharing off" }).click();
  await expect(page.getByRole("switch", { name: "Sharing on" })).toBeVisible();

  const shareUrl = await page.getByText(/\/r\//).textContent();
  expect(shareUrl).toBeTruthy();
  await page.getByRole("button", { name: "Done" }).click();

  // A fresh, signed-out browser context — proves the link is genuinely
  // public, not just reachable because the same session is still logged in.
  const publicContext = await browser.newContext();
  const publicPage = await publicContext.newPage();
  await publicPage.goto(shareUrl!.trim());
  await expect(publicPage.getByRole("heading", { name: "E2E Share User" })).toBeVisible();

  await page.getByRole("button", { name: "Shared", exact: true }).click();
  await page.getByRole("switch", { name: "Sharing on" }).click();
  await expect(page.getByRole("switch", { name: "Sharing off" })).toBeVisible();

  await publicPage.goto(shareUrl!.trim());
  // Brand identity rollout — 404 copy restyled per docs/restyle-backlog.md.
  await expect(
    publicPage.getByRole("heading", { name: "This page didn't make the cut" }),
  ).toBeVisible();

  await publicContext.close();
});

// Google-Docs-style redesign (2026-08-30, direct user feedback: the old
// always-inline toggle+link "takes so much space" in what should mostly
// be edit/preview) — sharing settings are hidden behind a compact trigger
// until clicked, not sprawled across the toolbar.
test("sharing settings are hidden behind a compact trigger until opened", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_SHARE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_SHARE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");

  const trigger = page.getByRole("button", { name: /^Share(d)?$/ });
  await expect(trigger).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toBeHidden();

  await trigger.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Share this resume" })).toBeVisible();
  await expect(page.getByRole("switch")).toBeVisible();

  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});
