import { randomBytes, randomUUID } from "node:crypto";

import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import { TEMPLATE_IDS, type PageFormat } from "../src/lib/validations/resume";
import { ResumeModel } from "../src/models/Resume";
import {
  connectAccounts,
  createAccount,
  deleteAccount,
  disconnectAccounts,
} from "./fixtures/accounts";
import { expect, test, type Page } from "./fixtures/test";
import { VISUAL_RESUME_CONTENT } from "./fixtures/visual-resume";

// Spec 0010, AC-8: the builder measures fit and pages in one animation frame
// (`batchMeasure`), every other page measures synchronously. The share page
// renders the same preview at the same physical width, so for one resume both
// must settle on the same fit level and page count. jsdom has no layout, so
// this is the only place that proves it.

const PAGE_FORMATS: PageFormat[] = ["a4", "letter"];

// The visual content fits one page in most templates; the long one repeats
// the jobs so the fit loop compresses and paging spills onto a second page.
const DENSITIES = {
  short: VISUAL_RESUME_CONTENT.employment,
  long: Array.from({ length: 4 }, () =>
    VISUAL_RESUME_CONTENT.employment.map((entry) => ({ ...entry, id: randomUUID() })),
  ).flat(),
};

type Case = { label: string; resumeId: string; shareId: string };

const password = randomUUID();
let accountId = "";
let email = "";
const cases: Case[] = [];

test.beforeAll(async () => {
  await connectAccounts();
  const account = await createAccount("fit-parity", {
    passwordHash: await bcrypt.hash(password, 12),
  });
  accountId = account.id;
  email = account.email;

  for (const templateId of TEMPLATE_IDS) {
    for (const pageFormat of PAGE_FORMATS) {
      for (const [density, employment] of Object.entries(DENSITIES)) {
        const shareId = randomBytes(9).toString("base64url");
        const resume = await ResumeModel.create({
          ...VISUAL_RESUME_CONTENT,
          employment,
          userId: new mongoose.Types.ObjectId(accountId),
          name: `Fit ${templateId} ${pageFormat} ${density}`,
          templateId,
          layoutSettings: { pageFormat },
          shareId,
          sharingEnabled: true,
        });
        cases.push({
          label: `${templateId} ${pageFormat} ${density}`,
          resumeId: resume._id.toString(),
          shareId,
        });
      }
    }
  }
});

test.afterAll(async () => {
  await ResumeModel.deleteMany({ userId: new mongoose.Types.ObjectId(accountId) });
  await deleteAccount(accountId);
  await disconnectAccounts();
});

// The settled sheet's fit level, and its page count measured the way
// usePagedPreview does: the widest column's scrollWidth over its own width.
async function settledFit(page: Page) {
  const sheet = page.locator('.resume-sheet[data-fit-ready="true"]').last();
  await sheet.waitFor();
  await page.evaluate(() => document.fonts.ready);
  return sheet.evaluate((el) => {
    const stacks = [...el.querySelectorAll<HTMLElement>(".sidebar-stack, .main-stack")];
    const columns = stacks.length > 0 ? stacks : [el as HTMLElement];
    const pages = Math.max(
      1,
      ...columns
        .filter((column) => column.clientWidth > 0)
        .map((column) => Math.round(column.scrollWidth / column.clientWidth)),
    );
    return { level: el.getAttribute("data-fit-level"), pages };
  });
}

test("the builder settles on the same fit and pages as the synchronous share page", async ({
  page,
}) => {
  test.setTimeout(10 * 60 * 1000);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");

  const seen = { levels: new Set<string | null>(), pages: new Set<number>() };
  for (const { label, resumeId, shareId } of cases) {
    await test.step(label, async () => {
      await page.goto(`/r/${shareId}`);
      const shared = await settledFit(page);

      await page.goto(`/builder/${resumeId}`);
      const builder = await settledFit(page);

      expect(builder, label).toEqual(shared);
      seen.levels.add(builder.level);
      seen.pages.add(builder.pages);
    });
  }

  // The cases only prove something if they reach compression and paging.
  expect(seen.levels.size, "fit levels reached").toBeGreaterThan(1);
  expect(seen.pages.has(2), "a case spans two pages").toBe(true);
});
