import { randomUUID } from "node:crypto";

import type { BrowserContext, Page } from "@playwright/test";
import bcrypt from "bcryptjs";

import { ResumeModel } from "../src/models/Resume";
import { E2E_BASE_URL } from "./env";
import {
  connectAccounts,
  createAccount,
  deleteAccount,
  disconnectAccounts,
} from "./fixtures/accounts";
import { expect, test } from "./fixtures/test";

// covers: spec 0014, AC-11 (and through it AC-1, AC-3, AC-4, AC-5), plus
// the parts of AC-2, AC-7, AC-8 and AC-9 only a real page can show. Two
// tabs of one browser on one resume; every test has a draft of its own.

test.beforeAll(connectAccounts);
test.afterAll(disconnectAccounts);

const PASSWORD = "E2eTestPassw0rd!";
const LOAD = "Load newer version";
const KEEP = "Keep my version";

const content = () => ({
  name: "Stale tab",
  templateId: "minimal",
  employment: [
    {
      id: "job-1",
      company: "Loaded",
      title: "Dev",
      location: "",
      startDate: "2020-01",
      endDate: "",
      current: true,
      description: "",
    },
  ],
  coverLetter: { templateId: "formal", body: "<p>Loaded letter</p>" },
});

async function anonDraft(context: BrowserContext) {
  const anonId = `e2e-stale-tab-${randomUUID()}`;
  const resume = await ResumeModel.create({ anonId, ...content() });
  await context.addCookies([{ name: "jovra_anon_draft", value: anonId, url: E2E_BASE_URL }]);
  return String(resume._id);
}

async function signIn(context: BrowserContext, email: string) {
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
}

async function openTab(context: BrowserContext, path: string) {
  const tab = await context.newPage();
  await tab.goto(path);
  await expect(tab.locator("[data-builder-ready]").first()).toBeAttached();
  return tab;
}

const company = (tab: Page) => tab.locator("#employment-0-company");
const letter = (tab: Page) => tab.locator('[contenteditable="true"]');
const banner = (tab: Page) => tab.getByRole("group", { name: "Changed in another tab or device" });
const button = (tab: Page, name: string) => banner(tab).getByRole("button", { name });

const stored = (id: string) => ResumeModel.findById(id).lean();
const storedCompany = async (id: string) => (await stored(id))?.employment[0]?.company;
const storedLetter = async (id: string) => (await stored(id))?.coverLetter?.body;

test("a stale tab cannot overwrite a job; it loads the newer one, or keeps its own", async ({
  context,
}) => {
  const id = await anonDraft(context);
  try {
    const oldTab = await openTab(context, "/builder");
    const newTab = await openTab(context, "/builder");

    await company(newTab).fill("From B");
    await expect.poll(() => storedCompany(id)).toBe("From B");

    await company(oldTab).fill("From A");
    await expect(banner(oldTab)).toBeVisible();
    await expect(oldTab.locator("[data-conflict-announcer]")).toContainText(
      "Experience: not saved",
    );
    expect(await storedCompany(id)).toBe("From B");

    // Typing elsewhere goes on, and is kept by "load newer".
    await oldTab.getByLabel("Full name").fill("Ada");
    await button(oldTab, LOAD).click();
    await expect(company(oldTab)).toHaveValue("From B");
    await expect(oldTab.getByLabel("Full name")).toHaveValue("Ada");
    await expect(banner(oldTab)).toBeHidden();
    await expect.poll(async () => (await stored(id))?.personalDetails.fullName).toBe("Ada");
    expect((await stored(id))?.sectionVersions.employment).toBe(1);

    // The next edit saves normally, which makes the other tab the old one.
    await company(oldTab).fill("From A again");
    await expect.poll(() => storedCompany(id)).toBe("From A again");
    await company(newTab).fill("Mine");
    await expect(banner(newTab)).toBeVisible();

    // Changed once more before the click: keep mine asks again.
    await company(oldTab).fill("Third");
    await expect.poll(() => storedCompany(id)).toBe("Third");
    await button(newTab, KEEP).click();
    await expect(banner(newTab)).toContainText("changed once more");
    expect(await storedCompany(id)).toBe("Third");
    await button(newTab, KEEP).click();
    await expect(banner(newTab)).toBeHidden();
    expect(await storedCompany(id)).toBe("Mine");
  } finally {
    await ResumeModel.deleteOne({ _id: id });
  }
});

// covers: spec 0014 AC-4, AC-9
test("load newer waits for its save after a lost keep mine, and an export waits for the template", async ({
  context,
}) => {
  const id = await anonDraft(context);
  try {
    const oldTab = await openTab(context, "/builder");
    const newTab = await openTab(context, "/builder");
    await company(newTab).fill("From B");
    await expect.poll(() => storedCompany(id)).toBe("From B");
    await company(oldTab).fill("From A");
    await expect(banner(oldTab)).toBeVisible();

    // Keep mine reaches the server, but its answer never comes back.
    await oldTab.route("**/builder", async (route) => {
      if (route.request().method() === "POST") {
        await route.fetch();
        await route.abort();
      } else {
        await route.fallback();
      }
    });
    await button(oldTab, KEEP).click();
    await expect.poll(() => storedCompany(id)).toBe("From A");
    await expect(button(oldTab, LOAD)).toBeEnabled();
    await oldTab.unroute("**/builder");

    // Still offline: the banner and the person's own text stay.
    await context.setOffline(true);
    await button(oldTab, LOAD).click();
    await expect(oldTab.getByText("COULDN'T SAVE")).toBeVisible();
    await expect(button(oldTab, LOAD)).toBeEnabled();
    await expect(company(oldTab)).toHaveValue("From A");

    await context.setOffline(false);
    await button(oldTab, LOAD).click();
    await expect(banner(oldTab)).toBeHidden();
    await expect(company(oldTab)).toHaveValue("From B");
    expect(await storedCompany(id)).toBe("From B");

    // A template picked offline stops the export, and nothing is requested.
    let exports = 0;
    oldTab.on("request", (request) => {
      exports += request.url().includes("/api/resumes/export") ? 1 : 0;
    });
    await oldTab.getByRole("link", { name: "Customize" }).click();
    await expect(oldTab.getByRole("button", { name: "Classic" })).toBeVisible();
    await context.setOffline(true);
    await oldTab.getByRole("button", { name: "Classic" }).click();
    await oldTab.getByRole("button", { name: "Export PDF" }).click();
    await expect(oldTab.getByText("SAVE YOUR CHANGES FIRST")).toBeVisible();
    expect(exports).toBe(0);

    await context.setOffline(false);
    const download = oldTab.waitForEvent("download");
    await oldTab.getByRole("button", { name: "Export PDF" }).click();
    await download;
    expect((await stored(id))?.templateId).toBe("classic");
  } finally {
    await ResumeModel.deleteOne({ _id: id });
  }
});

test("a template picked right before a reload is still stored", async ({ context }) => {
  const id = await anonDraft(context);
  try {
    const tab = await openTab(context, "/builder?tab=customize");
    await tab.getByRole("button", { name: "Classic" }).click();
    await tab.reload();
    await expect.poll(async () => (await stored(id))?.templateId).toBe("classic");
  } finally {
    await ResumeModel.deleteOne({ _id: id });
  }
});

test("a stale cover letter tab asks the same, and does not export until answered", async ({
  context,
}) => {
  const id = await anonDraft(context);
  try {
    const oldTab = await openTab(context, "/builder/cover-letter");
    const newTab = await openTab(context, "/builder/cover-letter");

    await letter(newTab).fill("Letter B");
    await expect.poll(() => storedLetter(id)).toContain("Letter B");

    // Export straight after typing: the save goes first, and is refused.
    let exports = 0;
    oldTab.on("request", (request) => {
      exports += request.url().includes("/api/resumes/export") ? 1 : 0;
    });
    await letter(oldTab).fill("Letter A");
    await oldTab.getByRole("button", { name: "Export PDF" }).click();
    await expect(banner(oldTab)).toBeVisible();
    await expect(oldTab.getByText("CHOOSE A VERSION FIRST")).toBeVisible();
    expect(exports).toBe(0);
    expect(await storedLetter(id)).toContain("Letter B");

    await button(oldTab, LOAD).click();
    await expect(letter(oldTab)).toHaveText("Letter B");

    await letter(oldTab).fill("Letter A2");
    await expect.poll(() => storedLetter(id)).toContain("Letter A2");
    await letter(newTab).fill("Letter B2");
    await expect(banner(newTab)).toBeVisible();
    await button(newTab, KEEP).click();
    await expect(banner(newTab)).toBeHidden();
    expect(await storedLetter(id)).toContain("Letter B2");
  } finally {
    await ResumeModel.deleteOne({ _id: id });
  }
});

test("signed in: of two saves sent together exactly one lands", async ({ context }) => {
  const account = await createAccount("stale-tab", {
    passwordHash: await bcrypt.hash(PASSWORD, 12),
  });
  const id = String((await ResumeModel.create({ userId: account.id, ...content() }))._id);
  try {
    await signIn(context, account.email);

    const a = await openTab(context, `/builder/${id}`);
    const b = await openTab(context, `/builder/${id}`);
    await Promise.all([company(a).fill("From A"), company(b).fill("From B")]);

    await expect.poll(async () => (await banner(a).count()) + (await banner(b).count())).toBe(1);
    const loser = (await banner(a).count()) ? "From A" : "From B";
    const after = await stored(id);
    expect(after?.employment[0].company).toBe(loser === "From A" ? "From B" : "From A");
    expect(after?.sectionVersions.employment).toBe(1);
  } finally {
    await ResumeModel.deleteOne({ _id: id });
    await deleteAccount(account.id);
  }
});

test("leaving asks first while a conflict is open, and an edit made just before a link is saved", async ({
  context,
}) => {
  const id = await anonDraft(context);
  try {
    const tab = await openTab(context, "/builder");
    const toLetter = tab.getByRole("button", { name: "Cover letter" });

    // No conflict: no question, and the waiting edit is sent, not dropped.
    await company(tab).fill("Typed, then left");
    await toLetter.click();
    await expect(tab).toHaveURL(/cover-letter$/);
    await expect.poll(() => storedCompany(id)).toBe("Typed, then left");

    const old = await openTab(context, "/builder");
    await ResumeModel.updateOne(
      { _id: id },
      { $set: { "employment.0.company": "Newer" }, $inc: { "sectionVersions.employment": 1 } },
    );
    await company(old).fill("Older");
    await expect(banner(old)).toBeVisible();

    // A `?tab=` link stays on the page, and the conflict waits on Edit.
    await old.getByRole("link", { name: "Customize" }).click();
    await expect(old).toHaveURL(/tab=customize/);
    await expect(old.getByRole("dialog", { name: /^Leave without/ })).toBeHidden();
    await old.getByRole("link", { name: "Edit" }).click();
    await expect(banner(old)).toBeVisible();

    await old.getByRole("button", { name: "Cover letter" }).click();
    await old.getByRole("button", { name: "Stay" }).click();
    await expect(old).toHaveURL(/tab=edit/);

    // Not page.reload(), which would wait for a load that "stay" cancels.
    const warned = old.waitForEvent("dialog");
    await old.evaluate(() => setTimeout(() => window.location.reload(), 0));
    const warning = await warned;
    expect(warning.type()).toBe("beforeunload");
    await warning.dismiss();
    await expect(company(old)).toHaveValue("Older");

    await old.getByRole("button", { name: "Cover letter" }).click();
    await old.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(old).toHaveURL(/cover-letter$/);
    expect(await storedCompany(id)).toBe("Newer");
  } finally {
    await ResumeModel.deleteOne({ _id: id });
  }
});

// A page that sent 0, or anything but the stored counter, would be refused
// on the first edit after every reload. covers: spec 0014, AC-1, AC-6
test("each of the four pages starts from the stored version, and from 0 when there is none", async ({
  browser,
  context,
}) => {
  const versions = { sectionVersions: { employment: 4, coverLetter: 7 } };
  const account = await createAccount("stale-tab-pages", {
    passwordHash: await bcrypt.hash(PASSWORD, 12),
  });
  const owned = String(
    (await ResumeModel.create({ userId: account.id, ...content(), ...versions }))._id,
  );
  const anonContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const draft = await anonDraft(anonContext);
  await ResumeModel.updateOne({ _id: draft }, { $set: versions });
  const legacyContext = await browser.newContext({ baseURL: E2E_BASE_URL });
  const legacy = await anonDraft(legacyContext);
  await ResumeModel.collection.updateOne(
    { _id: new ResumeModel.base.Types.ObjectId(legacy) },
    { $unset: { sectionVersions: "" } },
  );
  try {
    await signIn(context, account.email);
    for (const { tabs, id, path, from } of [
      { tabs: context, id: owned, path: `/builder/${owned}`, from: [4, 7] },
      { tabs: anonContext, id: draft, path: "/builder", from: [4, 7] },
      { tabs: legacyContext, id: legacy, path: "/builder", from: [0, 0] },
    ]) {
      const resume = await openTab(tabs, path);
      await company(resume).fill("Edited");
      await expect.poll(() => storedCompany(id)).toBe("Edited");
      await expect(banner(resume)).toBeHidden();

      const coverLetter = await openTab(tabs, `${path}/cover-letter`);
      await letter(coverLetter).fill("Edited letter");
      await expect.poll(() => storedLetter(id)).toContain("Edited letter");
      await expect(banner(coverLetter)).toBeHidden();

      expect((await stored(id))?.sectionVersions).toMatchObject({
        employment: from[0] + 1,
        coverLetter: from[1] + 1,
      });
    }
  } finally {
    await anonContext.close();
    await legacyContext.close();
    await ResumeModel.deleteMany({ _id: { $in: [owned, draft, legacy] } });
    await deleteAccount(account.id);
  }
});
