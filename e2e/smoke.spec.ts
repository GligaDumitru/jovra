import { expect, test } from "@playwright/test";

// Proves the E2E pipeline itself works (production build, webServer,
// browser, DB connection) before any real flow specs are layered on top.
test("home page loads and shows the hero", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Build a resume worth sharing." })).toBeVisible();
});

test("signed-out home page links to register and sign in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Get started" })).toHaveAttribute(
    "href",
    "/register",
  );
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toHaveAttribute(
    "href",
    "/login",
  );
});
