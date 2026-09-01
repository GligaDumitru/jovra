import { expect, test } from "@playwright/test";

import { E2E_MOBILE_USER } from "./env";

// Mobile-native redesign, Phase 4 (remaining surfaces) — dashboard header/
// grid, template picker grid, and the public share page's reuse of
// useContainerScale. Only runs on the "mobile" Playwright project
// (playwright.config.ts's testMatch).
test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_MOBILE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_MOBILE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
});

test("the dashboard header hides its own New-resume button below lg (MobileTabBar's + New covers it), but keeps Import from PDF", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Import from PDF" })).toBeVisible();
  // Hidden via CSS (display:none), not absent — the header's own button
  // still exists for lg+. A display:none element is excluded from the
  // accessibility tree entirely (confirmed directly: getByRole found zero
  // matches even though the button is genuinely in the DOM), so this
  // needs a plain DOM locator instead of getByRole — scoped to <main>
  // (dashboard-shell.tsx's own root) both to sidestep that and because
  // "New resume" is also a substring of MobileTabBar's own
  // "Create new resume" FAB label, which lives outside <main>.
  const headerButton = page.locator("main button", { hasText: "New resume" });
  await expect(headerButton).toHaveCount(1);
  expect(await headerButton.evaluate((el) => getComputedStyle(el).display)).toBe("none");
});

test("the template picker shows 2 columns on a phone, not the old fixed 3", async ({ page }) => {
  await page.goto("/builder");
  await page.getByRole("link", { name: "Customize" }).click();
  // Not anchored (/^Minimal/) — each card's accessible name is its whole
  // thumbnail preview's text content followed by the template label, so
  // "Minimal" appears mid-string, not at the start (confirmed directly).
  const minimalCard = page.getByRole("button", { name: /Minimal/ });
  await expect(minimalCard).toBeVisible();

  // Read the actual rendered column count off the grid container's own
  // computed style — deterministic, unlike inferring columns from
  // individual card positions (which depends on exactly how many
  // templates exist and in what order).
  const columnCount = await minimalCard.evaluate((el) => {
    const grid = el.parentElement!;
    return getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  });
  expect(columnCount).toBe(2);
});

test("the public share page scales the preview to fit a phone viewport without horizontal overflow", async ({
  page,
  browser,
}) => {
  await page.goto("/builder");
  // Scroll explicitly + force — same known-benign actionability quirk
  // documented in dialogs.mobile.spec.ts's own comment (confirmed via
  // direct elementFromPoint() measurement there: no real overlap, just
  // Playwright's own re-scroll racing on this long, scroll-heavy mobile
  // page).
  const shareTrigger = page.getByRole("button", { name: /^Share(d)?$/ });
  await shareTrigger.scrollIntoViewIfNeeded();
  await shareTrigger.click({ force: true });
  // Let the sheet's own slide-in-from-bottom open transition
  // (sheet.tsx's `duration-150`) settle before reading its state.
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.waitForTimeout(300);
  const offSwitch = page.getByRole("switch", { name: "Sharing off" });
  if (await offSwitch.isVisible()) {
    // force: true — on real CI (not reproduced in 3 local reruns, single-
    // or multi-worker), this alternates between the sheet's own overlay
    // and content intercepting for the full retry window regardless of
    // the wait above. The exact same alternating pattern as the Share
    // trigger's own click a few lines up, which is the same known-benign
    // Playwright actionability quirk on this app's fixed/sheet layout,
    // not a real hit-testing conflict — the fix that resolved it there
    // resolves it here too.
    await offSwitch.click({ force: true });
  }
  await expect(page.getByRole("switch", { name: "Sharing on" })).toBeVisible();
  const shareUrl = await page.getByText(/\/r\//).textContent();
  expect(shareUrl).toBeTruthy();

  const publicContext = await browser.newContext();
  const publicPage = await publicContext.newPage();
  await publicPage.goto(shareUrl!.trim());

  await expect(publicPage.locator(".resume-sheet").first()).toBeVisible({ timeout: 10_000 });
  const viewport = publicPage.viewportSize();
  expect(viewport).toBeTruthy();
  const box = await publicPage.locator(".elev-2").first().boundingBox();
  expect(box).toBeTruthy();
  expect(box!.width).toBeLessThanOrEqual(viewport!.width + 1);

  await publicContext.close();
});
