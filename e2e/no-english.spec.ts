import { randomUUID } from "node:crypto";

import bcrypt from "bcryptjs";
import mongoose from "mongoose";

import en from "../messages/en.json";
import fr from "../messages/fr.json";
import ro from "../messages/ro.json";
import { ResumeModel } from "../src/models/Resume";
import {
  connectAccounts,
  createAccount,
  deleteAccount,
  disconnectAccounts,
} from "./fixtures/accounts";
import { expect, test, type Page } from "./fixtures/test";

// Spec 0013, AC-12: in French, the main screens show no English catalog text,
// and nothing scrolls sideways at phone width. Each slice adds its screens.

type Catalog = { [key: string]: string | Catalog };

function flatten(catalog: Catalog, prefix = ""): [string, string][] {
  return Object.entries(catalog).flatMap(([key, value]) =>
    typeof value === "string" ? [[`${prefix}${key}`, value]] : flatten(value, `${prefix}${key}.`),
  );
}

// Fragments of the English text that must not appear: each value is split at
// its `{placeholders}`, and a fragment is skipped when it is short or when
// French spells that key the same way (Description, Photo, LinkedIn).
const frText = new Map(flatten(fr as Catalog));
const ENGLISH_FRAGMENTS = [
  ...new Set(
    flatten(en as Catalog)
      .filter(([key, value]) => frText.get(key) !== value)
      // ICU plurals are formatted before display, so their raw form never shows.
      .filter(([, value]) => !value.includes(", plural,"))
      .flatMap(([, value]) => value.split(/\{[^}]*\}/))
      .map((fragment) => fragment.trim())
      .filter((fragment) => fragment.length >= 4),
  ),
];

// The resume document prints in its own language (spec 0013, AC-7), so the
// preview sheet is checked too. Nothing on the page is skipped.
async function englishOnPage(page: Page) {
  // The static shell holds English text (the skip link, the auth and home
  // headings) until the reader's locale streams in; wait for that first.
  await expect(page.locator("a[href='#main-content']")).toHaveText(fr.Common.skipToContent);
  const texts = await page.evaluate(() => {
    const out: string[] = [document.title];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest("script,style,noscript")) continue;
      const style = getComputedStyle(parent);
      const srOnly = parent.closest(".sr-only");
      if (!srOnly && (style.display === "none" || style.visibility === "hidden")) continue;
      out.push(node.textContent ?? "");
    }
    for (const el of document.querySelectorAll("[aria-label],[placeholder]")) {
      out.push(el.getAttribute("aria-label") ?? "", el.getAttribute("placeholder") ?? "");
    }
    return out.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);
  });
  // Whole words only, so "Link" does not match inside "LinkedIn".
  return ENGLISH_FRAGMENTS.filter((fragment) => {
    const word = new RegExp(
      `(?<!\\p{L})${fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`,
      "u",
    );
    return texts.some((text) => word.test(text));
  });
}

const password = randomUUID();
let accountId = "";
let email = "";
let resumeId = "";
let romanianId = "";
let switchId = "";
const shareId = `no-english-${randomUUID()}`;

test.beforeAll(async () => {
  await connectAccounts();
  const account = await createAccount("no-english", {
    name: "Camille Martin",
    passwordHash: await bcrypt.hash(password, 12),
  });
  accountId = account.id;
  email = account.email;
  // Written in French, so user content can never match an English value.
  const resume = await ResumeModel.create({
    userId: new mongoose.Types.ObjectId(accountId),
    name: "Mon CV",
    documentLanguage: "fr",
    shareId,
    sharingEnabled: true,
    personalDetails: { fullName: "Camille Martin", headline: "Développeuse" },
    employment: [
      {
        id: randomUUID(),
        title: "Développeuse",
        company: "Société Générale",
        location: "Lyon",
        startDate: "2021-03",
        endDate: "",
        current: true,
        description: "<p>Conception des écrans de paiement.</p>",
      },
    ],
    education: [
      {
        id: randomUUID(),
        school: "Université de Lyon",
        degree: "Licence",
        field: "Informatique",
        startDate: "2016-09",
        endDate: "2019-06",
        current: false,
        description: "",
      },
    ],
    skills: [{ id: randomUUID(), name: "Accessibilité", level: 4 }],
    languages: [{ id: randomUUID(), name: "Espagnol", level: 3 }],
  });
  resumeId = resume._id.toString();
  // A Romanian resume opened from the French UI: the document is Romanian,
  // the screen around it French (spec 0013, AC-7).
  const userId = new mongoose.Types.ObjectId(accountId);
  const romanian = await ResumeModel.create({
    userId,
    name: "CV Ana",
    documentLanguage: "ro",
    personalDetails: { fullName: "Ana Popescu", headline: "Inginer software" },
    skills: [{ id: randomUUID(), name: "Accesibilitate", level: 4 }],
  });
  romanianId = romanian._id.toString();
  // Its own row, since the switch test changes the language.
  const toSwitch = await ResumeModel.create({
    userId,
    name: "CV à changer",
    documentLanguage: "fr",
    personalDetails: { fullName: "Léa Bernard" },
    skills: [{ id: randomUUID(), name: "Gestion de projet", level: 3 }],
  });
  switchId = toSwitch._id.toString();
});

test.afterAll(async () => {
  await ResumeModel.deleteMany({ userId: new mongoose.Types.ObjectId(accountId) });
  await deleteAccount(accountId);
  await disconnectAccounts();
});

test.beforeEach(async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "locale", value: "fr", url: baseURL! }]);
  await page.goto("/login");
  const login = fr.LoginWizard;
  await page.getByLabel(login.emailLabel).fill(email);
  await page.getByRole("button", { name: login.next }).click();
  await page.getByRole("button", { name: login.usePasswordInstead }).click();
  await page.getByLabel(login.passwordLabel).fill(password);
  await page.getByRole("button", { name: login.signIn }).click();
  await expect(page).toHaveURL("/");
});

const BUILDER_READY = "[data-builder-ready]";
const SCREENS = [
  { name: "builder", path: () => `/builder/${resumeId}`, ready: BUILDER_READY },
  {
    name: "builder customize",
    path: () => `/builder/${resumeId}?tab=customize`,
    ready: BUILDER_READY,
  },
  { name: "shared resume", path: () => `/r/${shareId}`, ready: ".resume-sheet" },
  {
    name: "cover letter",
    path: () => `/builder/${resumeId}/cover-letter`,
    ready: BUILDER_READY,
  },
  { name: "dashboard", path: () => "/dashboard", ready: "[data-resume-thumbnail]" },
  { name: "onboarding templates", path: () => "/builder/new", ready: "main h1" },
  { name: "home", path: () => "/", ready: `h1:has-text("${fr.Marketing.headline}")` },
  { name: "account", path: () => "/account", ready: `h1:has-text("${fr.Account.title}")` },
  {
    name: "missing page",
    path: () => "/no-such-page",
    ready: `h1:has-text("${fr.Errors.notFoundTitle}")`,
  },
];

for (const screen of SCREENS) {
  test(`${screen.name} shows no English in French`, async ({ page }) => {
    await page.goto(screen.path());
    await expect(page.locator(screen.ready).first()).toBeAttached();
    // Expand every section, so each form's labels are on the page.
    const expand = page.getByRole("button", { name: fr.Builder.expandAll });
    if (await expand.isVisible()) await expand.click();
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    expect(await englishOnPage(page)).toEqual([]);
  });

  test(`${screen.name} does not scroll sideways at 375px in French`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(screen.path());
    await expect(page.locator(screen.ready).first()).toBeAttached();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

// Signed out screens (spec 0013, slice 4): the home page, its upload dialog
// and the auth pages, each checked once its French heading has streamed in.
const SIGNED_OUT_SCREENS = [
  { name: "home", path: "/", heading: fr.Marketing.headline },
  { name: "login", path: "/login", heading: fr.Auth.signInTitle },
  { name: "register", path: "/register", heading: fr.Auth.createAccountTitle },
  { name: "forgot password", path: "/forgot-password", heading: fr.Auth.resetPasswordTitle },
];

test.describe("signed out", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await page.context().clearCookies();
    await page.context().addCookies([{ name: "locale", value: "fr", url: baseURL! }]);
  });

  for (const screen of SIGNED_OUT_SCREENS) {
    // covers: spec 0013 AC-12
    test(`${screen.name} shows no English in French`, async ({ page }) => {
      await page.goto(screen.path);
      await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", "fr");
      expect(await englishOnPage(page)).toEqual([]);
    });

    test(`${screen.name} does not scroll sideways at 375px in French`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto(screen.path);
      await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  // covers: spec 0013 AC-12
  test("the home upload dialog shows no English in French", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: fr.Marketing.uploadMyCv }).click();
    await expect(page.getByRole("dialog", { name: fr.Marketing.upload.title })).toBeVisible();
    expect(await englishOnPage(page)).toEqual([]);
  });
});

// covers: spec 0013 AC-12
test("the dashboard import dialog shows no English in French", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: fr.Dashboard.importFromPdf }).click();
  await expect(page.getByRole("dialog", { name: fr.Dashboard.import.title })).toBeVisible();
  expect(await englishOnPage(page)).toEqual([]);
});

// covers: spec 0013 AC-12
test("every onboarding step shows no English in French", async ({ page, baseURL }) => {
  const steps = fr.Onboarding;
  // Signed in, the wizard goes template, name, contact.
  await page.goto("/builder/new");
  await page.getByRole("button", { name: fr.Templates.names.minimal }).first().click();
  await expect(page.getByRole("heading", { name: steps.nameTitle })).toBeVisible();
  expect(await englishOnPage(page)).toEqual([]);
  await page.getByRole("button", { name: steps.continue }).click();
  await expect(page.getByRole("heading", { name: steps.contactTitle })).toBeVisible();
  expect(await englishOnPage(page)).toEqual([]);

  // Signed out, the social step comes between template and name.
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "locale", value: "fr", url: baseURL! }]);
  await page.goto("/builder/new");
  await page.getByRole("button", { name: fr.Templates.names.minimal }).first().click();
  await expect(page.getByRole("heading", { name: steps.socialTitle })).toBeVisible();
  expect(await englishOnPage(page)).toEqual([]);
});

// covers: spec 0013 AC-7
test("a shared French resume prints French headings", async ({ page }) => {
  await page.goto(`/r/${shareId}`);
  const sheet = page.locator(".resume-sheet").first();
  await expect(sheet).toHaveAttribute("lang", "fr");
  await expect(sheet).toContainText(fr.ResumeDocument.experience);
  await expect(sheet).toContainText(fr.ResumeDocument.present);
  // The social image's alt text is document text too, and the image loads.
  const ogImage = page.locator('meta[property="og:image"]');
  await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute(
    "content",
    fr.ResumeDocument.defaultName,
  );
  const image = await page.request.get((await ogImage.getAttribute("content"))!);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/png");
});

test("a Romanian resume prints in Romanian inside the French builder", async ({ page }) => {
  await page.goto(`/builder/${romanianId}`);
  await expect(page.locator(BUILDER_READY).first()).toBeAttached();
  const sheet = page.locator(".resume-sheet").first();
  await expect(sheet).toHaveAttribute("lang", "ro");
  await expect(sheet).toContainText(ro.ResumeDocument.skills);
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  expect(await englishOnPage(page)).toEqual([]);
});

// covers: spec 0013 AC-6
test("changing the resume language switches the preview at once and is saved", async ({ page }) => {
  await page.goto(`/builder/${switchId}?tab=customize`);
  await expect(page.locator(BUILDER_READY).first()).toBeAttached();
  const sheet = page.locator(".resume-sheet").first();
  await expect(sheet).toContainText(fr.ResumeDocument.skills);

  await page.getByRole("button", { name: fr.Builder.customizeTabs.text, exact: true }).click();
  await page.getByRole("combobox", { name: fr.Builder.text.documentLanguage }).click();
  await page.getByRole("option", { name: "Română" }).click();
  await expect(sheet).toHaveAttribute("lang", "ro");
  await expect(sheet).toContainText(ro.ResumeDocument.skills);

  await expect
    .poll(async () => (await ResumeModel.findById(switchId).lean())?.documentLanguage)
    .toBe("ro");
});
