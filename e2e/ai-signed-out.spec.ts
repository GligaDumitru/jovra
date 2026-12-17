import { expect, test } from "./fixtures/test";

// Spec 0007, AC-1: the builder AI tools need an account. A signed out
// visitor still sees every AI button, and a click answers with a link to
// sign in instead of calling the model. The sign in check runs before the
// "AI configured" check, so this is the same in CI (no AI credentials) and
// locally.
const SIGN_IN_TEXT = "Sign in to use the AI tools.";

test("a signed out visitor gets a sign in link from the AI tools", async ({ page }) => {
  await page.goto("/builder");
  await page.getByRole("button", { name: "AI tools" }).click();

  // The AI feedback tab asks for a critique as soon as it opens.
  const feedbackLink = page
    .locator('[role="tabpanel"]:not([hidden])')
    .getByRole("link", { name: SIGN_IN_TEXT });
  await expect(feedbackLink).toBeVisible({ timeout: 15_000 });
  await expect(feedbackLink).toHaveAttribute("href", "/login");

  await page.getByRole("tab", { name: "Keyword gap" }).click();
  const keywordPanel = page.locator('[role="tabpanel"]:not([hidden])');
  await keywordPanel.getByLabel("Job description keyword gap").fill("Senior React engineer");
  await keywordPanel.getByRole("button", { name: "Analyze" }).click();
  await expect(keywordPanel.getByRole("link", { name: SIGN_IN_TEXT })).toHaveAttribute(
    "href",
    "/login",
  );
});

test("a signed out visitor gets a sign in link from the cover letter draft", async ({ page }) => {
  await page.goto("/builder/cover-letter");
  await page.getByLabel("Generate from a job description").fill("Senior React engineer");
  await page.getByRole("button", { name: "Generate draft" }).click();

  const link = page.getByRole("link", { name: SIGN_IN_TEXT });
  await expect(link).toBeVisible({ timeout: 15_000 });
  await expect(link).toHaveAttribute("href", "/login");
});
