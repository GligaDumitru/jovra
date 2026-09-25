import { expect, test } from "@playwright/test";

// Proves the E2E pipeline itself works (production build, webServer,
// browser, DB connection) before any real flow specs are layered on top.
test("home page loads and shows the hero", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Build a resume worth sharing." })).toBeVisible();
});

test("signed-out home page links to the onboarding wizard and shows the upload option", async ({
  page,
}) => {
  await page.goto("/");
  // Both the header and the homepage itself render their own "Create my
  // resume" CTA (site-header.tsx / home-cta.tsx) — .first() matches the
  // established pattern this same test already uses for "Sign in" below.
  await expect(page.getByRole("link", { name: "Create my resume" }).first()).toHaveAttribute(
    "href",
    "/builder/new",
  );
  await expect(page.getByRole("button", { name: "Upload my CV" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toHaveAttribute(
    "href",
    "/login",
  );
});
