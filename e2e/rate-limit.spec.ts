import { expect, type Page, test } from "@playwright/test";

import { E2E_LOCKOUT_MAGIC_LINK_TOKEN, E2E_LOCKOUT_USER, E2E_RATE_LIMIT_USER } from "./env";

// lib/rate-limit.ts meters the auth forms against a shared MongoDB counter,
// so a limit holds across function instances. These drive the real forms:
// the limits live in the server actions behind them.
//
// Each spec exhausts a budget keyed on an address of its own. That
// isolation matters: every other spec shares this machine's IP address, so
// a per-source limit low enough to test would block the whole suite.

// Waits for the server action's own response, not for text on the page:
// the previous attempt's message can still be there when the next starts.
async function submit(page: Page, button: string) {
  const path = new URL(page.url()).pathname;
  const answered = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === path,
  );
  await page.getByRole("button", { name: button, exact: true }).click();
  await answered;
}

test("mail to one address stops at the limit, without affecting other addresses", async ({
  page,
}) => {
  test.setTimeout(60_000);

  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(E2E_RATE_LIMIT_USER.email);

  // The email-reset bucket allows 20 per hour per recipient. Sequential,
  // not parallel: the point is the count, and concurrent requests would
  // only prove the upsert is atomic (covered in the unit tests).
  for (let attempt = 0; attempt < 20; attempt++) {
    await submit(page, "Send reset link");
    await expect(page.getByText("a reset link is on its way")).toBeVisible();
  }

  await submit(page, "Send reset link");
  await expect(page.getByText("Too many requests. Try again in a little while.")).toBeVisible();

  // Another recipient still has their own budget: one bombed inbox must
  // not take the form down for everyone else.
  await page.getByLabel("Email").fill("someone-else@jovra.test");
  await submit(page, "Send reset link");
  await expect(page.getByText("a reset link is on its way")).toBeVisible();

  // Nor may it stop the owner of that inbox from signing in.
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_RATE_LIMIT_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByText("Too many requests")).toBeHidden();
});

test("20 wrong passwords block password sign-in on an account, but not its magic link", async ({
  page,
}) => {
  test.setTimeout(90_000);

  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_LOCKOUT_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();

  await page.getByLabel("Password").fill("WrongPassword1!");
  for (let attempt = 0; attempt < 20; attempt++) {
    await submit(page, "Sign in");
    await expect(page.getByText("Invalid email or password")).toBeVisible();
  }

  const limited = page.getByText(
    "Too many attempts. Try again in 15 minutes, or sign in with an email link.",
  );
  await submit(page, "Sign in");
  await expect(limited).toBeVisible();

  await page.getByLabel("Password").fill(E2E_LOCKOUT_USER.password);
  await submit(page, "Sign in");
  await expect(limited).toBeVisible();
  await expect(page).toHaveURL("/login");

  await page.goto(`/login-link?token=${E2E_LOCKOUT_MAGIC_LINK_TOKEN}`);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/dashboard");
});

// Deleted in favour of the server actions: a second way in was how the
// forms ended up without the limits the routes had.
for (const path of ["register", "forgot-password", "reset-password"]) {
  test(`POST /api/auth/${path} no longer exists`, async ({ request }) => {
    const response = await request.post(`/api/auth/${path}`, {
      data: { name: "X", email: "old-route@jovra.test", password: "LongEnough1!", token: "t" },
    });
    expect([400, 404, 405]).toContain(response.status());
  });
}
