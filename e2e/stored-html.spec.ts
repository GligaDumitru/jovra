import { randomBytes } from "node:crypto";

import { expect, test } from "./fixtures/test";

import { ResumeModel } from "../src/models/Resume";
import { connectAccounts, createAccount, disconnectAccounts } from "./fixtures/accounts";

// The read side wall on its own (spec 0004, AC-8). The bad HTML is written
// straight into the database, past every save action and so past the save
// time sanitizer, the way an old row or a missed save path would hold it.
// Only the cleaning on read stands between it and the share page visitor.

test.beforeAll(connectAccounts);
test.afterAll(disconnectAccounts);

const PAYLOAD = [
  "<p>Built the billing platform.</p>",
  '<img src=x onerror="window.__xss=1;alert(1)">',
  '<a href="javascript:window.__xss=1;alert(1)">Click me</a>',
  '<a href="//evil.com/path">Portfolio</a>',
].join("");

test("a share page runs no script stored in a resume and rewrites a protocol relative link", async ({
  page,
}) => {
  const account = await createAccount("stored-html");
  const shareId = `e2ehtml${randomBytes(6).toString("hex")}`;
  await ResumeModel.create({
    userId: account.id,
    name: "Stored HTML Resume",
    templateId: "minimal",
    personalDetails: { fullName: "E2E Stored Html" },
    employment: [
      {
        id: "e2e-stored-html-1",
        company: "Acme",
        title: "Engineer",
        startDate: "2020-01",
        current: true,
        description: PAYLOAD,
      },
    ],
    shareId,
    sharingEnabled: true,
    shareExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });

  const dialogs: string[] = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });

  await page.goto(`/r/${shareId}`);

  // The page otherwise renders: the name and the clean part of the text.
  await expect(page.getByRole("heading", { name: "E2E Stored Html" })).toBeVisible();
  await expect(page.getByText("Built the billing platform.")).toBeVisible();

  // The protocol relative link now points at an explicit https:// address,
  // and the javascript: link kept its text but lost its href.
  await expect(page.getByRole("link", { name: "Portfolio" })).toHaveAttribute(
    "href",
    "https://evil.com/path",
  );
  await expect(page.getByText("Click me")).toBeVisible();
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
  await expect(page.locator("img[onerror]")).toHaveCount(0);

  // Give an image error handler time to fire, had one survived.
  await page.waitForLoadState("load");
  expect(await page.evaluate(() => (window as { __xss?: unknown }).__xss)).toBeUndefined();
  expect(dialogs).toEqual([]);
});

// Spec 0005, AC-6: a stored link with a script scheme (only an import
// could have written one) never renders as an href, and a scheme-less one
// renders as https. Written with create(), which runs no URL check, so
// the bad links reach the database the way an old import left them.
test("a share page renders no javascript: link from a stored resume", async ({ page }) => {
  const account = await createAccount("stored-links");
  const shareId = `e2elink${randomBytes(6).toString("hex")}`;
  await ResumeModel.create({
    userId: account.id,
    name: "Stored Links Resume",
    templateId: "minimal",
    personalDetails: { fullName: "E2E Stored Links" },
    links: [
      { id: "l1", label: "Evil", url: "javascript:window.__xss=1", type: "other" },
      { id: "l2", label: "Tabbed", url: "java\tscript:window.__xss=1", type: "other" },
      { id: "l3", label: "Site", url: "e2e-links.example.com", type: "portfolio" },
    ],
    shareId,
    sharingEnabled: true,
    shareExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });

  await page.goto(`/r/${shareId}`);

  await expect(page.getByRole("heading", { name: "E2E Stored Links" })).toBeVisible();
  await expect(page.locator('a[href*="script:"]')).toHaveCount(0);
  await expect(page.locator('a[href="https://e2e-links.example.com"]')).not.toHaveCount(0);
});
