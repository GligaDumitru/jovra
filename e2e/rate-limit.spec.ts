import { expect, test } from "@playwright/test";

import { E2E_RATE_LIMIT_USER } from "./env";

// Nothing in this app was metered: registration, password reset, magic
// links, onboarding account creation, uploads, AI calls and PDF export
// were all unbounded. lib/rate-limit.ts meters them against a shared
// MongoDB counter so the limit holds across function instances.
//
// Mail is limited per recipient, so this spec hammers one address of its
// own. That isolation matters: every other spec shares this machine's
// address, and the sign-in flow itself starts with a mail send, so a
// per-source limit low enough to test would 429 the whole suite.
test("mail to one address stops at the limit with a 429, without affecting other addresses", async ({
  request,
}) => {
  test.setTimeout(60_000);

  const target = E2E_RATE_LIMIT_USER.email;

  // The email-send bucket allows 20 per hour per recipient. Sequential,
  // not parallel: the point is the count, and concurrent requests would
  // only prove the upsert is atomic (covered in the unit tests).
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 20; attempt++) {
    const response = await request.post("/api/auth/forgot-password", { data: { email: target } });
    statuses.push(response.status());
  }
  expect(statuses).toEqual(Array(20).fill(200));

  const limited = await request.post("/api/auth/forgot-password", { data: { email: target } });
  expect(limited.status()).toBe(429);
  expect(Number(limited.headers()["retry-after"])).toBeGreaterThan(0);
  await expect(limited.json()).resolves.toMatchObject({ error: expect.any(String) });

  // Another recipient still has their own budget — one bombed inbox must
  // not take the endpoint down for everyone else.
  const other = await request.post("/api/auth/forgot-password", {
    data: { email: "someone-else@jovra.test" },
  });
  expect(other.status()).toBe(200);
});
