import { expect, test } from "@playwright/test";

import { E2E_LINK_USER, E2E_TEST_USER } from "./env";

test.describe("login wizard", () => {
  test("email step, then password step, signs in the seeded user", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(E2E_TEST_USER.email);
    await page.getByRole("button", { name: "Next" }).click();

    await expect(page.getByText(E2E_TEST_USER.email)).toBeVisible();
    await page.getByRole("button", { name: "Use password instead" }).click();

    await page.getByLabel("Password").fill(E2E_TEST_USER.password);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL("/");
    await expect(page.getByRole("link", { name: E2E_TEST_USER.name })).toBeVisible();
  });

  test("the password step can go back to the method choice", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(E2E_TEST_USER.email);
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Use password instead" }).click();

    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByRole("button", { name: "Send email code" })).toBeVisible();
  });

  test("requesting an email code moves to the code step, and a wrong code is rejected", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(E2E_TEST_USER.email);
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Send email code" }).click();

    // requestLoginCodeAction never surfaces a Resend send failure to the
    // client (same non-throwing pattern as password-reset — see
    // src/lib/auth/service.ts's requestLoginCode) so this transition
    // happens identically whether or not the email really got delivered,
    // unlike e2e/auth.spec.ts's own registration test which *does* branch
    // on CI. What this deliberately doesn't (and can't) assert is the real
    // happy path of typing the actual mailed code — there's no test-inbox
    // integration in this project to read that value against, the same
    // real-value limitation the PDF-import E2E tests already accept for
    // their own live-AI-Gateway call. Verified locally by hand instead.
    await expect(page.getByText(/We emailed a 6-digit code/)).toBeVisible({ timeout: 15_000 });

    await page.getByLabel("Code").fill("000000");
    await page.getByRole("button", { name: "Verify" }).click();
    await expect(page.getByText("That code is invalid or expired.")).toBeVisible();
    await expect(page).toHaveURL("/login");
  });

  test("a malformed code is rejected client-side, no server round trip", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(E2E_TEST_USER.email);
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Send email code" }).click();
    await expect(page.getByText(/We emailed a 6-digit code/)).toBeVisible({ timeout: 15_000 });

    await page.getByLabel("Code").fill("12ab");
    await page.getByRole("button", { name: "Verify" }).click();
    await expect(page.getByText("Enter the 6-digit code")).toBeVisible();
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
    await expect(page.getByRole("link", { name: E2E_LINK_USER.name })).toBeVisible();
  });

  test("visiting /link-account with no email shows a fallback, not a crash", async ({ page }) => {
    await page.goto("/link-account");
    await expect(page.getByRole("heading", { name: "Nothing to link" })).toBeVisible();
  });
});
