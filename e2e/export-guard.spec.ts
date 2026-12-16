import { randomInt, randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";

import { ExportLeaseModel } from "../src/models/ExportLease";
import { RateLimitModel } from "../src/models/RateLimit";
import { ResumeModel } from "../src/models/Resume";
import { E2E_BASE_URL } from "./env";
import { connectAccounts, disconnectAccounts } from "./fixtures/accounts";
import { expect, test } from "./fixtures/test";

// The export guard against the real server and database (spec 0006). Every
// test is a signed out draft seeded straight into the database, keyed on
// the x-forwarded-for address the test fixture gives each test, so its
// budget and lease belong to it alone.

test.beforeAll(connectAccounts);
test.afterAll(disconnectAccounts);

const HOUR = 60 * 60 * 1000;

function anonCounterId(address: string) {
  return `export-anon:ip:${address}:${Math.floor(Date.now() / HOUR) * HOUR}`;
}

async function exportCount(address: string) {
  const doc = await RateLimitModel.findById(anonCounterId(address)).lean<{ count: number }>();
  return doc?.count ?? 0;
}

// A signed out draft the page's cookie points at, removed after the test.
async function withAnonDraft(page: Page, run: () => Promise<void>) {
  const anonId = `e2e-export-guard-${randomUUID()}`;
  const resume = await ResumeModel.create({
    anonId,
    name: "Export guard",
    templateId: "minimal",
    personalDetails: { fullName: "Export Guard" },
  });
  await page.context().addCookies([{ name: "jovra_anon_draft", value: anonId, url: E2E_BASE_URL }]);
  try {
    await run();
  } finally {
    await ResumeModel.deleteOne({ _id: resume._id });
  }
}

function addressOf(headers: Record<string, string> | undefined) {
  const address = headers?.["x-forwarded-for"];
  if (!address) {
    throw new Error("The test fixture sets x-forwarded-for on every request");
  }
  return address;
}

// covers: spec 0006 AC-1
test("a cross site export is refused with 403 and spends nothing; a direct one downloads", async ({
  page,
  extraHTTPHeaders,
}) => {
  const address = addressOf(extraHTTPHeaders);
  await withAnonDraft(page, async () => {
    for (const site of ["cross-site", "same-site"]) {
      const refused = await page.request.get("/api/resumes/export", {
        headers: { "Sec-Fetch-Site": site },
      });
      expect(refused.status()).toBe(403);
      expect(await refused.json()).toEqual({ error: "cross_site" });
    }
    expect(await exportCount(address)).toBe(0);

    // Opening the link in the address bar sends `none`.
    const direct = await page.request.get("/api/resumes/export", {
      headers: { "Sec-Fetch-Site": "none" },
    });
    expect(direct.status()).toBe(200);
    expect((await direct.body()).subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(await exportCount(address)).toBe(1);
  });
});

// covers: spec 0006 AC-2
test("an anonymous caller past 10 PDF exports in the hour gets 429 with Retry-After", async ({
  page,
  extraHTTPHeaders,
}) => {
  const address = addressOf(extraHTTPHeaders);
  await withAnonDraft(page, async () => {
    // The 10 exports already spent, without 10 real renders.
    await RateLimitModel.create({
      _id: anonCounterId(address),
      count: 10,
      expiresAt: new Date(Date.now() + HOUR),
    });

    const response = await page.request.get("/api/resumes/export");

    expect(response.status()).toBe(429);
    expect(Number(response.headers()["retry-after"])).toBeGreaterThan(0);
    // DOCX has its own budget and still works.
    expect((await page.request.get("/api/resumes/export-docx")).status()).toBe(200);
  });
});

// covers: spec 0006 AC-3, AC-4
test("a live lease refuses the export with 409 and a refund; an expired one is taken over", async ({
  page,
  extraHTTPHeaders,
}) => {
  const address = addressOf(extraHTTPHeaders);
  const key = `ip:${address}`;
  await withAnonDraft(page, async () => {
    try {
      await ExportLeaseModel.create({
        _id: key,
        token: "someone-elses-export",
        expiresAt: new Date(Date.now() + 60_000),
        createdAt: new Date(),
      });

      const refused = await page.request.get("/api/resumes/export-cover-letter");
      expect(refused.status()).toBe(409);
      expect(await refused.json()).toEqual({ error: "already_running" });
      expect(await exportCount(address)).toBe(0);
      // Not this request's lease, so it is still there.
      expect(await ExportLeaseModel.exists({ _id: key, token: "someone-elses-export" })).not.toBe(
        null,
      );

      // A lease nobody released stops counting once it expires.
      await ExportLeaseModel.updateOne({ _id: key }, { expiresAt: new Date(Date.now() - 1_000) });
      const taken = await page.request.get("/api/resumes/export");
      expect(taken.status()).toBe(200);
      // Released after the render.
      expect(await ExportLeaseModel.exists({ _id: key })).toBeNull();
    } finally {
      await ExportLeaseModel.deleteOne({ _id: key });
    }
  });
});

// covers: spec 0006 AC-4
test("two PDF exports started together by one caller: one renders, the other gets 409", async ({
  page,
  extraHTTPHeaders,
}) => {
  const address = addressOf(extraHTTPHeaders);
  await withAnonDraft(page, async () => {
    const statuses = (
      await Promise.all([
        page.request.get("/api/resumes/export"),
        page.request.get("/api/resumes/export-cover-letter"),
      ])
    ).map((response) => response.status());

    expect(statuses.sort()).toEqual([200, 409]);
    // Only the render was charged; the 409 was given back.
    expect(await exportCount(address)).toBe(1);
    // After the first one ends, a new export works.
    expect((await page.request.get("/api/resumes/export")).status()).toBe(200);
  });
});

// covers: spec 0006 AC-14
test("an export for a resume that does not exist answers 404 and keeps its charge", async ({
  page,
  extraHTTPHeaders,
}) => {
  const address = addressOf(extraHTTPHeaders);
  // A draft cookie that points at nothing, like an expired anon draft.
  await page
    .context()
    .addCookies([
      { name: "jovra_anon_draft", value: `e2e-missing-${randomUUID()}`, url: E2E_BASE_URL },
    ]);

  const missing = await page.request.get("/api/resumes/export");

  expect(missing.status()).toBe(404);
  expect(await exportCount(address)).toBe(1);
});

// covers: spec 0006 AC-3, AC-8, AC-15
test("a third PDF export while two render gets 503 busy and spends nothing", async ({
  playwright,
}) => {
  // Three separate callers, so no lease or budget is shared: only the
  // server's two render slots are.
  const callers = await Promise.all(
    [1, 2, 3].map(async () => {
      const anonId = `e2e-export-guard-${randomUUID()}`;
      const address = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
      await ResumeModel.create({
        anonId,
        name: "Export guard",
        templateId: "minimal",
        personalDetails: { fullName: "Export Guard" },
      });
      const api = await playwright.request.newContext({
        baseURL: E2E_BASE_URL,
        extraHTTPHeaders: { "x-forwarded-for": address, cookie: `jovra_anon_draft=${anonId}` },
      });
      return { anonId, address, api };
    }),
  );
  try {
    const responses = await Promise.all(
      callers.map((caller) => caller.api.get("/api/resumes/export")),
    );
    const statuses = responses.map((response) => response.status());
    expect([...statuses].sort()).toEqual([200, 200, 503]);

    const refused = statuses.indexOf(503);
    const { address, api } = callers[refused]!;
    expect(await responses[refused]!.json()).toEqual({ error: "busy" });
    expect(await exportCount(address)).toBe(0);
    expect(await ExportLeaseModel.exists({ _id: `ip:${address}` })).toBeNull();
    // Once the two renders end, the refused caller gets a file.
    expect((await api.get("/api/resumes/export")).status()).toBe(200);
  } finally {
    await Promise.all(callers.map((caller) => caller.api.dispose()));
    await ResumeModel.deleteMany({ anonId: { $in: callers.map((caller) => caller.anonId) } });
  }
});
