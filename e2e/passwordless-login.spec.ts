import { expect, test } from "@playwright/test";

import { E2E_LINK_USER, E2E_MAGIC_LINK_TOKEN, E2E_TEST_USER } from "./env";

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

  test("explains a refused GitHub sign in, in the visitor's language", async ({
    page,
    context,
    baseURL,
  }) => {
    await page.goto("/login?error=github_email_unverified");
    await expect(page.getByText("GitHub has no verified email for you.")).toBeVisible();
    await page.goto("/login?error=github_unavailable");
    await expect(page.getByText("GitHub did not respond.")).toBeVisible();

    await context.addCookies([{ name: "locale", value: "es", url: baseURL }]);
    await page.reload();
    await expect(page.getByText("GitHub no ha respondido.")).toBeVisible();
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

  // The emailed link used to sign the visitor in on the GET itself,
  // which made it login CSRF: anyone who could get a victim's browser to
  // follow a link could sign that victim into an account of their
  // choosing. It now lands on a confirmation page, and the token leaves
  // the address bar as soon as the page has it.
  test("an emailed link lands on a confirmation page and signs nobody in by itself", async ({
    page,
  }) => {
    await page.goto("/login-link?token=not-a-real-token");

    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    // No session was established just by arriving.
    await expect(page.getByRole("link", { name: "Dashboard" })).toHaveCount(0);
    // And the token is out of the visible URL and this history entry.
    await expect(page).toHaveURL("/login-link");
  });

  test("confirming with an invalid token reports it instead of signing in", async ({ page }) => {
    await page.goto("/login-link?token=not-a-real-token");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByText(/invalid or has expired/i)).toBeVisible();
    await expect(page).toHaveURL("/login-link");
  });

  // The half that matters: a real token still signs the user in, just on
  // a press rather than on arrival.
  test("confirming a valid token signs the user in", async ({ page }) => {
    await page.goto(`/login-link?token=${E2E_MAGIC_LINK_TOKEN}`);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL("/");
    await page.goto("/dashboard");
    await expect(page).toHaveURL("/dashboard");
  });

  test("a link with no token at all explains itself rather than erroring", async ({ page }) => {
    await page.goto("/login-link");

    await expect(page.getByText(/missing its sign-in code/i)).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to login" })).toBeVisible();
  });

  // Links already in inboxes when this shipped still have to work.
  test("the old route forwards to the confirmation page, carrying the token", async ({ page }) => {
    await page.goto("/api/auth/login-link?token=not-a-real-token");

    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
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

  // The page's email is an unauthenticated query parameter, so it must not
  // answer whether an address is registered: a real account with no linking
  // under way looks exactly like no account at all.
  test("an address with no pending link reveals nothing, registered or not", async ({ page }) => {
    await page.goto(`/link-account?email=${encodeURIComponent(E2E_TEST_USER.email)}`);
    await expect(page.getByRole("heading", { name: "Nothing to link" })).toBeVisible();
    await expect(page.getByLabel("Password")).toBeHidden();

    await page.goto("/link-account?email=definitely-not-registered@jovra.test");
    await expect(page.getByRole("heading", { name: "Nothing to link" })).toBeVisible();
    await expect(page.getByLabel("Password")).toBeHidden();
  });
});
