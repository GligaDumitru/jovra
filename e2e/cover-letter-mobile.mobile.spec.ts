import { expect, test } from "./fixtures/test";

import { E2E_MOBILE_USER } from "./env";

// Mobile-native redesign, Phase 3 — cover-letter-shell.tsx's mirror of the
// resume builder's Phase 2 mode-switcher. Only runs on the "mobile"
// Playwright project (playwright.config.ts's testMatch).
test("the Edit/Preview mode-switcher works, and Export PDF stays reachable from Preview", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_MOBILE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_MOBILE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");

  await page.goto("/builder");
  await expect(page).toHaveURL(/\/builder\/[a-f0-9]{24}/, { timeout: 10_000 });
  const resumeId = page.url().match(/\/builder\/([a-f0-9]{24})/)![1];
  await page.goto(`/builder/${resumeId}/cover-letter`);
  await expect(page.locator("[data-builder-ready]").first()).toBeAttached();

  await expect(page.getByLabel("Generate from a job description")).toBeVisible();

  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByLabel("Generate from a job description")).toBeHidden();
  // Export stays reachable from Preview — a real Phase 2/3 regression this
  // session already found once in the resume builder and fixed the same
  // way (see cover-letter-shell.tsx's own comment on why the footer isn't
  // tab-gated).
  await expect(page.getByRole("button", { name: "Export PDF" })).toBeVisible();

  await page.getByRole("button", { name: "Edit" }).click();
  await expect(page.getByLabel("Generate from a job description")).toBeVisible();
});
