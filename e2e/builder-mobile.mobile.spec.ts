import { expect, test } from "./fixtures/test";

import { E2E_MOBILE_USER } from "./env";

// Mobile-native redesign, Phase 2 (builder screen). Only runs on the
// "mobile" Playwright project (playwright.config.ts's testMatch) — a real
// phone-width viewport, not just a resized desktop window, so these
// exercise the actual `lg:hidden`/`useIsMobile()`-gated code paths that
// never activate under the desktop project's own suite.
test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_MOBILE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_MOBILE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");
  await expect(page.locator("[data-builder-ready]").first()).toBeAttached();
});

test("the mode-switcher shows a real Preview tab below lg, alongside Edit/Customize", async ({
  page,
}) => {
  await expect(page.getByRole("link", { name: "Edit" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Preview", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Customize" })).toBeVisible();
});

test("switching to Preview hides the edit forms and shows the live resume preview, scaled to fit the viewport", async ({
  page,
}) => {
  await expect(page.getByLabel("Full name")).toBeVisible();

  await page.getByRole("link", { name: "Preview", exact: true }).click();
  await expect(page).toHaveURL(/tab=preview/);

  await expect(page.getByLabel("Full name")).toBeHidden();
  const preview = page.locator(".resume-sheet").first();
  await expect(preview).toBeVisible();

  // The scale-to-fit wrapper (use-container-scale.ts) must keep the
  // rendered preview from overflowing the phone viewport horizontally —
  // the whole point of Phase 2's fix, replacing the old "narrow, tall
  // column that needs horizontal scroll" mobile bug.
  const viewport = page.viewportSize();
  expect(viewport).toBeTruthy();
  const box = await page.locator(".elev-paper").first().boundingBox();
  expect(box).toBeTruthy();
  expect(box!.width).toBeLessThanOrEqual(viewport!.width + 1);

  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page).toHaveURL(/tab=edit/);
  await expect(page.getByLabel("Full name")).toBeVisible();
});

test("the mobile section-pill nav jumps to and expands a collapsed section", async ({ page }) => {
  // Collapse the whole Experience *section* (its own h2 toggle — same
  // mechanism builder.spec.ts's desktop "collapse all" test already
  // exercises), not an individual entry within it: MobileSectionNav's
  // pills operate on BuilderShell's own section-level collapsedSections,
  // a separate piece of state from EmploymentForm's own per-entry
  // collapsedIds. "Experience" is ambiguous with the pill's own label, so
  // the section's own <h2> (not the pill's plain-text button) disambiguates.
  await page.getByRole("heading", { name: "Experience" }).click();
  await expect(page.getByLabel("Company")).toHaveCount(0);

  await page
    .getByRole("navigation", { name: "Jump to section" })
    .getByRole("button", { name: "Experience" })
    .click();

  // Re-expanding remounts EmploymentForm fresh — both seeded entries show
  // their own Company field again (its per-entry collapse state resets).
  await expect(page.getByLabel("Company")).toHaveCount(2, { timeout: 5_000 });
});

test("Employment entries show ↑/↓ move buttons instead of a drag handle, and reorder on tap", async ({
  page,
}) => {
  // Scoped to the Experience section specifically. Both the top-level
  // Experience section itself and the *entries within* it get ↑/↓ buttons
  // on mobile now — distinct accessible names ("Move Experience section
  // up/down" vs. plain "Move up"/"Move down") keep the two levels from
  // colliding in a single query within this shared DOM subtree.
  const employmentSection = page.locator("#section-employment");
  await expect(employmentSection.getByRole("button", { name: "Drag to reorder" })).toHaveCount(0);
  await expect(
    employmentSection.getByRole("button", { name: "Move Experience section down" }),
  ).toHaveCount(1);

  const entryToggles = employmentSection.getByRole("button", {
    name: /^(Engineer at Acme|Manager at Widgets)/,
  });
  await expect(entryToggles.first()).toHaveText(/^Engineer at Acme/);

  await employmentSection.getByRole("button", { name: "Move down", exact: true }).first().click();

  await expect(entryToggles.first()).toHaveText(/^Manager at Widgets/);
});
