import { type Browser, expect, type Page, test } from "@playwright/test";

import {
  accountById,
  connectAccounts,
  createAccount,
  disconnectAccounts,
  storedToken,
} from "./fixtures/accounts";

// Against the real database on purpose: whether a token can be used twice, and
// whether two accounts can both have GitHub removed, is up to MongoDB, so a
// test with a fake one cannot tell.

test.beforeAll(connectAccounts);
test.afterAll(disconnectAccounts);

async function twoBrowsers(browser: Browser, path: string): Promise<[Page, Page]> {
  const open = async () => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(path);
    return page;
  };
  return Promise.all([open(), open()]);
}

const KINDS = [
  {
    kind: "password reset",
    field: "passwordResetToken",
    path: "/reset-password",
    button: "Reset password",
    refused: "Invalid or expired reset link.",
    landsOn: "/login?reset=1",
    account: {},
  },
  {
    kind: "email verification",
    field: "emailVerificationToken",
    path: "/verify-email",
    button: "Confirm my email",
    refused: "That verification link is invalid or expired.",
    landsOn: "/login?verified=1",
    account: { emailVerifiedAt: null },
  },
  {
    kind: "magic link",
    field: "loginLinkToken",
    path: "/login-link",
    button: "Sign in",
    refused: "That link is invalid or has expired.",
    landsOn: "/",
    account: {},
  },
];

for (const { kind, field, path, button, refused, landsOn, account } of KINDS) {
  test(`AC-9: of two browsers using one ${kind} token at once, one succeeds`, async ({
    browser,
  }) => {
    const token = storedToken(field);
    const { id } = await createAccount("race", { ...account, ...token.fields });
    const pages = await twoBrowsers(browser, `${path}?token=${token.raw}`);
    if (field === "passwordResetToken") {
      await Promise.all(pages.map((page) => page.getByLabel("New password").fill("N3wPassw0rd!")));
    }

    await Promise.all(
      pages.map((page) => page.getByRole("button", { name: button, exact: true }).click()),
    );

    const outcomes = await Promise.all(
      pages.map(async (page) => {
        const message = page.getByText(refused);
        // Success always leaves the page; a refusal stays on it.
        await expect
          .poll(async () => new URL(page.url()).pathname !== path || (await message.isVisible()))
          .toBe(true);
        const { pathname, search } = new URL(page.url());
        return pathname === path ? "refused" : pathname + search;
      }),
    );
    expect(outcomes.sort()).toEqual([landsOn, "refused"]);
    expect(await accountById(id)).toMatchObject({
      [`${field}Hash`]: null,
      emailVerifiedAt: expect.any(Date),
    });

    await Promise.all(pages.map((page) => page.context().close()));
  });
}

test("AC-13: a reset drops GitHub and every other way in, on two accounts side by side", async ({
  page,
}) => {
  for (const label of ["first", "second"]) {
    const reset = storedToken("passwordResetToken");
    const { id } = await createAccount(label, {
      githubId: `e2e-${reset.raw}`,
      image: "https://avatars.test/1.png",
      pendingGithubId: "someone-else",
      pendingGithubImage: "https://avatars.test/2.png",
      pendingGithubLinkExpiresAt: new Date(Date.now() + 60_000),
      ...reset.fields,
      ...storedToken("loginLinkToken").fields,
      ...storedToken("emailVerificationToken").fields,
      ...storedToken("onboardingClaimToken").fields,
    });

    await page.goto(`/reset-password?token=${reset.raw}`);
    await page.getByLabel("New password").fill("N3wPassw0rd!");
    await page.getByRole("button", { name: "Reset password" }).click();
    await expect(page).toHaveURL("/login?reset=1");

    const account = await accountById(id);
    expect(account).toMatchObject({
      image: null,
      pendingGithubId: null,
      pendingGithubImage: null,
      pendingGithubLinkExpiresAt: null,
      passwordResetTokenHash: null,
      passwordResetTokenExpiresAt: null,
      loginLinkTokenHash: null,
      loginLinkTokenExpiresAt: null,
      emailVerificationTokenHash: null,
      emailVerificationTokenExpiresAt: null,
      onboardingClaimTokenHash: null,
      onboardingClaimTokenExpiresAt: null,
      sessionsValidFrom: expect.any(Date),
      passwordHash: expect.any(String),
    });
    // Gone, not null: the unique index allows only one null.
    expect(account).not.toHaveProperty("githubId");
  }
});
