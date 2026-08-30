import { expect, test } from "@playwright/test";

import { E2E_SHARE_USER } from "./env";

test("enabling sharing produces a working public link, disabling it 404s that link", async ({
  page,
  browser,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_SHARE_USER.email);
  await page.getByLabel("Password").fill(E2E_SHARE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");

  await page.getByRole("button", { name: "Sharing off" }).click();
  await expect(page.getByRole("button", { name: "Sharing on" })).toBeVisible();

  const shareUrl = await page.getByText(/\/r\//).textContent();
  expect(shareUrl).toBeTruthy();

  // A fresh, signed-out browser context — proves the link is genuinely
  // public, not just reachable because the same session is still logged in.
  const publicContext = await browser.newContext();
  const publicPage = await publicContext.newPage();
  await publicPage.goto(shareUrl!.trim());
  await expect(publicPage.getByRole("heading", { name: "E2E Share User" })).toBeVisible();

  await page.getByRole("button", { name: "Sharing on" }).click();
  await expect(page.getByRole("button", { name: "Sharing off" })).toBeVisible();

  await publicPage.goto(shareUrl!.trim());
  // Brand identity rollout — 404 copy restyled per docs/restyle-backlog.md.
  await expect(
    publicPage.getByRole("heading", { name: "This page didn't make the cut" }),
  ).toBeVisible();

  await publicContext.close();
});
