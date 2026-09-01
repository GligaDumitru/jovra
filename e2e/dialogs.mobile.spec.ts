import { expect, test } from "@playwright/test";

import { E2E_SHARE_USER } from "./env";

// Mobile-native redesign, Phase 1 (primitives) — Dialog now renders as a
// bottom sheet below `lg` (dialog.tsx), for every consumer, with no
// call-site changes. Only runs on the "mobile" Playwright project
// (playwright.config.ts's testMatch), which emulates a real phone
// viewport — this is the one behavior change from Phase 1 that's actually
// visible on a route, so it's the one thing worth a real E2E check rather
// than only the unit-level primitive coverage.
test("a dialog renders as a bottom sheet, not a centered popup, on a mobile viewport", async ({
  page,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_SHARE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_SHARE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");

  await page.getByRole("button", { name: /^Share(d)?$/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();

  // Assert computed style rather than a bounding box — the open animation
  // (data-open:slide-in-from-bottom) transiently offsets the rendered box
  // via `transform` while it's still playing, which would make a
  // boundingBox() snapshot flaky depending on exactly when it's read. The
  // *layout* box (position/inset/width) settles immediately and is what
  // actually distinguishes a bottom sheet from Dialog's centered popup
  // (`fixed top-1/2 left-1/2 ... -translate-1/2`).
  const style = await dialog.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { position: cs.position, left: cs.left, right: cs.right, bottom: cs.bottom };
  });
  expect(style.position).toBe("fixed");
  expect(style.left).toBe("0px");
  expect(style.right).toBe("0px");
  expect(style.bottom).toBe("0px");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
