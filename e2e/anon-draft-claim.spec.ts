import { randomUUID } from "node:crypto";

import { encode } from "next-auth/jwt";

import { ResumeModel } from "../src/models/Resume";
import { E2E_BASE_URL } from "./env";
import { connectAccounts, createAccount, disconnectAccounts } from "./fixtures/accounts";
import { expect, test } from "./fixtures/test";
import { serverEnv } from "./server-env";

// Spec 0009, AC-4: a signed in user who still carries the anon draft cookie
// gets the draft on their first builder load, and the builder then clears
// the cookie, so later loads run no claim write. The draft and the account
// are new and belong to this test alone.

const SESSION_COOKIE = "authjs.session-token";
const ANON_COOKIE = "jovra_anon_draft";

test.beforeAll(connectAccounts);
test.afterAll(disconnectAccounts);

test("the first builder load claims the anon draft and then clears its cookie", async ({
  page,
}) => {
  const { id: userId } = await createAccount("anon-claim");
  const anonId = `e2e-anon-claim-${randomUUID()}`;
  const draft = await ResumeModel.create({ anonId, name: "Anon claim draft" });

  const session = await encode({
    token: { sub: userId, authAt: Date.now() },
    secret: serverEnv.AUTH_SECRET,
    salt: SESSION_COOKIE,
  });
  await page.context().addCookies([
    { name: SESSION_COOKIE, value: session, url: E2E_BASE_URL, httpOnly: true },
    { name: ANON_COOKIE, value: anonId, url: E2E_BASE_URL, httpOnly: true },
  ]);

  // The id less route redirects to the newest resume: the claimed draft.
  await page.goto("/builder");
  await expect(page).toHaveURL(`/builder/${draft._id}`);

  const claimed = await ResumeModel.findById(draft._id).lean();
  expect(String(claimed?.userId)).toBe(userId);
  expect(claimed?.anonId).toBeNull();

  await expect
    .poll(async () => (await page.context().cookies()).some((c) => c.name === ANON_COOKIE))
    .toBe(false);

  // Still signed in, and the next load is a plain builder load.
  await page.reload();
  await expect(page).toHaveURL(`/builder/${draft._id}`);
  expect((await page.context().cookies()).some((c) => c.name === SESSION_COOKIE)).toBe(true);
});
