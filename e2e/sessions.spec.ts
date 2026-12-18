import { encode } from "next-auth/jwt";
import { expect, type Page, test } from "./fixtures/test";

import { E2E_BASE_URL } from "./env";
import {
  connectAccounts,
  createAccount,
  deleteAccount,
  disconnectAccounts,
} from "./fixtures/accounts";
import { serverEnv } from "./server-env";

// How a session ends, on a real cookie. The ages cannot be waited out, so the
// cookies are made here, signed with the secret the server under test uses.

const COOKIE = "authjs.session-token";
const DAY_MS = 24 * 60 * 60 * 1000;

test.beforeAll(connectAccounts);
test.afterAll(disconnectAccounts);

async function openWithSession(page: Page, token: { sub: string; authAt?: number }) {
  const value = await encode({ token, secret: serverEnv.AUTH_SECRET, salt: COOKIE });
  await page
    .context()
    .addCookies([
      { name: COOKIE, value, url: E2E_BASE_URL, httpOnly: true, sameSite: "Lax" as const },
    ]);
  await page.goto("/dashboard");
}

async function expectSignedOut(page: Page) {
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fdashboard$/);
  const cookies = await page.context().cookies();
  expect(cookies.filter((cookie) => cookie.name.startsWith(COOKIE))).toEqual([]);
}

// Spec 0009 AC-3: the proxy no longer looks the user up, so it keeps a
// deleted or revoked user's cookie (it grants nothing). The page's own
// check, getSession, refuses them and sends them to sign in.
async function expectRefusedByPage(page: Page) {
  await expect(page).toHaveURL(/\/login\?callbackUrl=(%2F|\/)dashboard$/);
}

test("AC-10: a deleted user is signed out on the next request", async ({ page }) => {
  const { id } = await createAccount("deleted");
  await openWithSession(page, { sub: id, authAt: Date.now() });
  await expect(page).toHaveURL("/dashboard");

  await deleteAccount(id);
  await page.goto("/dashboard");

  await expectRefusedByPage(page);
});

test("a session from before a password reset is refused", async ({ page }) => {
  const authAt = Date.now() - 60_000;
  const { id } = await createAccount("revoked", { sessionsValidFrom: new Date() });

  await openWithSession(page, { sub: id, authAt });

  await expectRefusedByPage(page);
});

test("AC-11: a session still works 89 days after the sign in", async ({ page }) => {
  const { id } = await createAccount("day89");

  await openWithSession(page, { sub: id, authAt: Date.now() - 89 * DAY_MS });

  await expect(page).toHaveURL("/dashboard");
});

test("AC-11: a session ends 90 days after the sign in, however fresh its cookie", async ({
  page,
}) => {
  const { id } = await createAccount("day91");

  await openWithSession(page, { sub: id, authAt: Date.now() - 91 * DAY_MS });

  await expectSignedOut(page);
});

test("AC-11: a session with no recorded sign in time is ended", async ({ page }) => {
  const { id } = await createAccount("undated");

  await openWithSession(page, { sub: id });

  await expectSignedOut(page);
});

test("a session signed with another secret is refused", async ({ page }) => {
  const { id } = await createAccount("forged");
  const value = await encode({
    token: { sub: id, authAt: Date.now() },
    secret: "not-the-secret-of-this-server",
    salt: COOKIE,
  });
  await page.context().addCookies([{ name: COOKIE, value, url: E2E_BASE_URL }]);

  await page.goto("/dashboard");

  await expect(page).toHaveURL(/\/login/);
});
