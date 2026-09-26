import { expect, test } from "@playwright/test";

import { E2E_LINK_USER, E2E_TEST_USER } from "./env";

test.describe("login wizard", () => {
  test("email step, then password step, signs in the seeded user", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(E2E_TEST_USER.email);
    await page.getByRole("button", { name: "Next" }).click();

    await expect(page.getByText("Check your inbox")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Use password instead" }).click();

    await page.getByLabel("Password").fill(E2E_TEST_USER.password);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL("/");
    // The header shows a single "Account" button outside the app shell now
    // — the name itself only appears once inside the dropdown, reachable
    // from /dashboard (see e2e/auth.spec.ts's own log-in/log-out test for
    // that full path).
    await expect(page.getByRole("link", { name: "Account" })).toBeVisible();
  });

  test("the password step can go back to the start step", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(E2E_TEST_USER.email);
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("Check your inbox")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Use password instead" }).click();

    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByLabel("Email")).toBeVisible();
  });

  test("requesting the link shows the check-your-inbox screen with no forgot-password or register link", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(E2E_TEST_USER.email);
    await page.getByRole("button", { name: "Next" }).click();

    // requestLoginLinkAction never surfaces a Resend send failure to the
    // client (same non-throwing pattern as password-reset — see
    // src/lib/auth/service.ts's requestLoginLink) so this transition
    // happens identically whether or not the email really got delivered,
    // unlike e2e/auth.spec.ts's own registration test which *does* branch
    // on CI. What this deliberately doesn't (and can't) assert is the real
    // happy path of clicking the actual mailed link — there's no test-inbox
    // integration in this project to read that value against, the same
    // real-value limitation the PDF-import E2E tests already accept for
    // their own live-AI-Gateway call. Verified locally by hand instead; the
    // route handler itself is covered below with a deliberately bad token.
    await expect(page.getByText(new RegExp(`link to ${E2E_TEST_USER.email}`))).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Forgot your password?")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Register" })).toHaveCount(0);
  });

  test("visiting the login-link route with an invalid token redirects to login with an error", async ({
    page,
  }) => {
    await page.goto("/api/auth/login-link?token=not-a-real-token");
    await expect(page).toHaveURL(/\/login\?error=invalid_token/);
    await expect(page.getByText(/invalid or expired/i)).toBeVisible();
  });
});

test.describe("GitHub account linking", () => {
  test("a wrong password is rejected, the correct password links and signs in", async ({
    page,
  }) => {
    await page.goto(`/link-account?email=${encodeURIComponent(E2E_LINK_USER.email)}`);
    await expect(
      page.getByText(`An account already exists for ${E2E_LINK_USER.email}`),
    ).toBeVisible();

    await page.getByLabel("Password").fill("WrongPassword1!");
    await page.getByRole("button", { name: "Link account and sign in" }).click();
    await expect(page.getByText("Incorrect password.")).toBeVisible();
    await expect(page).toHaveURL(/\/link-account/);

    await page.getByLabel("Password").fill(E2E_LINK_USER.password);
    await page.getByRole("button", { name: "Link account and sign in" }).click();

    await expect(page).toHaveURL("/");
    await expect(page.getByRole("link", { name: "Account" })).toBeVisible();
  });

  test("visiting /link-account with no email shows a fallback, not a crash", async ({ page }) => {
    await page.goto("/link-account");
    await expect(page.getByRole("heading", { name: "Nothing to link" })).toBeVisible();
  });
});
