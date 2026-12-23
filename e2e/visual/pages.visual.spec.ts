import { expect, test } from "../fixtures/test";

import { E2E_VISUAL_SHARE_ID, VISUAL_RESUME_IDS } from "../env";
import { VISUAL_RESUME_CONTENT } from "../fixtures/visual-resume";
import { expectScreenshot, openForScreenshot } from "./helpers";

const { fullName } = VISUAL_RESUME_CONTENT.personalDetails;

// The four key pages, on desktop and on a phone. No masks: with the seed
// and the clock fixed, nothing on them moves.
test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("landing page", async ({ page }) => {
    await openForScreenshot(page, "/");
    await expectScreenshot(page, "home");
  });

  test("shared resume", async ({ page }) => {
    await openForScreenshot(page, `/r/${E2E_VISUAL_SHARE_ID}`);
    await expect(page.getByText(fullName).first()).toBeVisible();
    await expectScreenshot(page, "shared-resume");
  });
});

test("dashboard", async ({ page }) => {
  await openForScreenshot(page, "/dashboard");
  await expect(page.getByRole("textbox", { name: "Rename Visual minimal" })).toBeVisible();
  // Card previews mount once near the screen (spec 0012, AC-9): wait until
  // every thumbnail in view holds its preview, so the shot matches today's.
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll("[data-resume-thumbnail]"))
          .filter((box) => {
            const { top, bottom } = box.getBoundingClientRect();
            return top < window.innerHeight && bottom > 0;
          })
          .every((box) => box.querySelector(".resume-sheet")),
      ),
    )
    .toBe(true);
  await expectScreenshot(page, "dashboard");
});

test("builder", async ({ page }) => {
  await openForScreenshot(page, `/builder/${VISUAL_RESUME_IDS.minimal}`, { liveEditors: true });
  await expect(page.getByLabel("Full name").first()).toHaveValue(fullName);
  await expectScreenshot(page, "builder");
});
