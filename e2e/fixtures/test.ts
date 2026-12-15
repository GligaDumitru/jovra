import { randomInt } from "node:crypto";

import { test as base } from "@playwright/test";

// Everything from Playwright, with `test` replaced by the one below. Specs
// import from here instead of "@playwright/test".
export * from "@playwright/test";

// Every request a test makes carries an x-forwarded-for address of its own.
// Per address limits (src/lib/rate-limit.ts) key on that header, and the
// whole suite otherwise runs from one machine: twenty signed out drafts
// across all specs would use up the `anon-draft` bucket and fail whichever
// test came next. A random 10.x.y.z per test (retries included) keeps every
// test's budget separate; global-setup clears the counters between runs.
//
// Applies to the `page`, `context` and `request` fixtures. A context a test
// opens itself with browser.newContext() does not inherit it.
export const test = base.extend({
  extraHTTPHeaders: async ({ extraHTTPHeaders }, provide) => {
    const address = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
    await provide({ ...extraHTTPHeaders, "x-forwarded-for": address });
  },
});
