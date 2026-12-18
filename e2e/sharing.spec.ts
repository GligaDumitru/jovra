import { randomBytes } from "node:crypto";

import { expect, test } from "./fixtures/test";

import { ResumeModel } from "../src/models/Resume";
import {
  E2E_EXPIRED_SHARE_ID,
  E2E_SHARE_PAGINATED_USER,
  E2E_SHARE_ROTATE_USER,
  E2E_SHARE_USER,
} from "./env";
import { connectAccounts, createAccount, disconnectAccounts } from "./fixtures/accounts";

test("enabling sharing produces a working public link, disabling it 404s that link", async ({
  page,
  browser,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_SHARE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_SHARE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");

  // Google-Docs-style redesign (2026-08-30) — sharing settings live behind
  // a compact "Share" trigger button now, not inline in the toolbar.
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("switch", { name: "Sharing off" }).click();
  await expect(page.getByRole("switch", { name: "Sharing on" })).toBeVisible();

  const shareUrl = await page.getByText(/\/r\//).textContent();
  expect(shareUrl).toBeTruthy();
  await page.getByRole("button", { name: "Done" }).click();

  // A fresh, signed-out browser context — proves the link is genuinely
  // public, not just reachable because the same session is still logged in.
  const publicContext = await browser.newContext();
  const publicPage = await publicContext.newPage();
  await publicPage.goto(shareUrl!.trim());
  await expect(publicPage.getByRole("heading", { name: "E2E Share User" })).toBeVisible();

  await page.getByRole("button", { name: "Shared", exact: true }).click();
  await page.getByRole("switch", { name: "Sharing on" }).click();
  await expect(page.getByRole("switch", { name: "Sharing off" })).toBeVisible();

  await publicPage.goto(shareUrl!.trim());
  // Brand identity rollout — 404 copy restyled per docs/restyle-backlog.md.
  await expect(
    publicPage.getByRole("heading", { name: "This page didn't make the cut" }),
  ).toBeVisible();

  await publicContext.close();
});

// Direct user feedback: the public share page used to render as one long
// vertical scroll no matter how much content a resume had, unlike the
// builder's own live preview (a real page-by-page pager, resume-pager.tsx).
// It now opts into the same paginated mode (shared-resume-viewer.tsx). The
// header/name block only ever renders once in the DOM regardless of page
// count — pagination here is pure CSS multi-column layout (use-paged-
// preview.ts), not a per-page re-render — so this also guards against the
// header appearing to repeat on page 2+.
test("a shared resume that overflows one page shows a working pager matching the real exported PDF's page count, with the header rendered only once", async ({
  page,
  browser,
}) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_SHARE_PAGINATED_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_SHARE_PAGINATED_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");

  // Belt-and-suspenders on top of global-setup.ts pinning this dedicated
  // account's templateId to "minimal" on every run — Essential
  // deliberately never shows this pager (its CSS Grid layout can't
  // combine with multi-column pagination, see template-styles.ts), so an
  // explicit re-select here keeps this test honest even if that seed ever
  // drifts.
  await page.getByRole("link", { name: "Customize" }).click();
  await page.getByRole("button", { name: "Minimal" }).click();
  await page.getByRole("link", { name: "Edit" }).click();

  // Deliberately huge, same technique as builder.spec.ts's own overflow
  // test — enough to overflow one page even after every compression level
  // (use-one-page-fit.ts) has been tried.
  const hugeSummary = "This sentence exists purely to force page overflow in a test. ".repeat(200);
  await page.getByLabel("Summary").fill(hugeSummary);
  const summarySaved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await page.getByLabel("Full name").click(); // blur to trigger autosave
  // The debounced autosave landing client-side (asserted by the pager
  // appearing in the live preview) is not the same moment the write has
  // actually reached the DB — the public share page below reads straight
  // from Mongo, not from this page's own React state, so it must wait for
  // the real network round trip too, not just the client-visible effect.
  await expect(page.getByRole("button", { name: "Next page" })).toBeVisible({ timeout: 10_000 });
  await summarySaved;

  await page.getByRole("button", { name: /^Share(d)?$/ }).click();
  const offSwitch = page.getByRole("switch", { name: "Sharing off" });
  if (await offSwitch.isVisible()) {
    await offSwitch.click();
  }
  await expect(page.getByRole("switch", { name: "Sharing on" })).toBeVisible();
  const shareUrl = await page.getByText(/\/r\//).textContent();
  expect(shareUrl).toBeTruthy();
  await page.getByRole("button", { name: "Done" }).click();

  const publicContext = await browser.newContext();
  const publicPage = await publicContext.newPage();
  await publicPage.goto(shareUrl!.trim());

  const heading = publicPage.getByRole("heading", { name: "E2E Share Paginated User" });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveCount(1);

  const nextPageButton = publicPage.getByRole("button", { name: "Next page" });
  await expect(nextPageButton).toBeVisible({ timeout: 10_000 });
  const pagerLabel = publicPage.getByText(/^1 \/ \d+$/);
  await expect(pagerLabel).toBeVisible();

  // Regression guard for the exact bug this session's own fix addresses:
  // the pager's page count used to silently diverge from the real
  // exported PDF's actual page count, because .resume-sheet rendered at a
  // different pixel width in each place (builder ~820px, share page
  // ~672px, Puppeteer's unset default 800px viewport) — and text wrapping
  // is width-dependent, so the same content produced a genuinely
  // different number of pages in each. All three now render at the same
  // real physical page width (page-dimensions.ts). A crude but reliable
  // page-count signal straight from the PDF's own raw bytes — no PDF
  // parsing library in this project's dependencies, and this project
  // already trusts "%PDF-"/zip-magic-number checks elsewhere (see
  // builder.spec.ts's own export tests) for "is this a real X," so the
  // same level of rigor applies here.
  const pagerTotalPages = Number((await pagerLabel.textContent())!.split("/")[1].trim());
  const pdfResponse = await page.request.get("/api/resumes/export");
  expect(pdfResponse.status()).toBe(200);
  const pdfBuffer = await pdfResponse.body();
  const pdfPageCount = (pdfBuffer.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  expect(pdfPageCount).toBe(pagerTotalPages);

  const preview = publicPage.locator(".resume-sheet[data-paginated]").last();
  const scrollLeftBefore = await preview.evaluate((el) => el.scrollLeft);
  await nextPageButton.click();
  await expect(publicPage.getByText(/^2 \/ \d+$/)).toBeVisible();
  // Same DOM-stays-put-only-scrollLeft-moves reasoning as builder.spec.ts's
  // own pager test — every page's content is always in the DOM at once.
  await expect(async () => {
    const scrollLeftAfter = await preview.evaluate((el) => el.scrollLeft);
    expect(scrollLeftAfter).toBeGreaterThan(scrollLeftBefore);
  }).toPass({ timeout: 5_000 });

  // The header/name is part of that one continuous flowing DOM subtree
  // (resume-preview.tsx), not repeated per page — still exactly one on
  // screen after navigating to page 2.
  await expect(heading).toHaveCount(1);

  await publicContext.close();
});

// Google-Docs-style redesign (2026-08-30, direct user feedback: the old
// always-inline toggle+link "takes so much space" in what should mostly
// be edit/preview) — sharing settings are hidden behind a compact trigger
// until clicked, not sprawled across the toolbar.
test("sharing settings are hidden behind a compact trigger until opened", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_SHARE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_SHARE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");

  const trigger = page.getByRole("button", { name: /^Share(d)?$/ });
  await expect(trigger).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toBeHidden();

  await trigger.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Share this resume" })).toBeVisible();
  await expect(page.getByRole("switch")).toBeVisible();

  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});

// A share link used to be permanent and irrevocable short of turning
// sharing off for everyone. These cover the two halves of the fix: a
// link can be replaced without disabling sharing, and an expired one
// stops working on its own.
test("getting a new link revokes the old one while sharing stays on", async ({ page, browser }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_SHARE_ROTATE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_SHARE_ROTATE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");

  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("switch", { name: "Sharing off" }).click();
  await expect(page.getByRole("switch", { name: "Sharing on" })).toBeVisible();

  const firstUrl = (await page.getByText(/\/r\//).textContent())!.trim();

  await page.getByRole("button", { name: "Get a new link" }).click();
  await expect(page.getByRole("button", { name: "New link created" })).toBeVisible();

  const secondUrl = (await page.getByText(/\/r\//).textContent())!.trim();
  expect(secondUrl).not.toBe(firstUrl);

  const publicContext = await browser.newContext();
  const publicPage = await publicContext.newPage();

  // The new link works...
  await publicPage.goto(secondUrl);
  await expect(publicPage.getByRole("heading", { name: "E2E Share Rotate User" })).toBeVisible();

  // ...and the old one is gone, without sharing having been turned off.
  await publicPage.goto(firstUrl);
  await expect(
    publicPage.getByRole("heading", { name: "This page didn't make the cut" }),
  ).toBeVisible();

  await publicContext.close();
  await expect(page.getByRole("switch", { name: "Sharing on" })).toBeVisible();
});

test("a share link past its expiry no longer resolves", async ({ page }) => {
  // Seeded already expired (global-setup.ts) — the 90-day window cannot
  // be waited out in a test, and faking the server's clock from here
  // would prove less than seeding the state the clock produces.
  await page.goto(`/r/${E2E_EXPIRED_SHARE_ID}`);
  await expect(page.getByRole("heading", { name: "This page didn't make the cut" })).toBeVisible();
});

test.describe("hidden private fields", () => {
  test.beforeAll(connectAccounts);
  test.afterAll(disconnectAccounts);

  // The share page passes personalDetails to a client component, so anything
  // in it reaches the browser in the React payload even when nothing on the
  // page shows it. Checks the raw response body, not what is visible.
  test("a shared resume sends no hidden date of birth, marital status or photo", async ({
    page,
    request,
  }) => {
    const account = await createAccount("share-hidden");
    const shareId = `e2ehidden${randomBytes(6).toString("hex")}`;
    const photoPath = "resume-photos/22222222-2222-4222-8222-222222222222.jpg";
    await ResumeModel.create({
      userId: account.id,
      name: "Hidden Fields Resume",
      templateId: "minimal",
      personalDetails: {
        fullName: "E2E Hidden Fields",
        dateOfBirth: "1901-02-03",
        showDateOfBirth: false,
        maritalStatus: "Hiddenmaritalvalue",
        showMaritalStatus: false,
        photo: {
          url: `https://e2estore.public.blob.vercel-storage.com/${photoPath}`,
          pathname: photoPath,
        },
        showPhoto: false,
      },
      shareId,
      sharingEnabled: true,
      shareExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const response = await request.get(`/r/${shareId}`);
    expect(response.status()).toBe(200);
    const body = await response.text();
    expect(body).toContain("E2E Hidden Fields");
    expect(body).not.toContain("1901-02-03");
    expect(body).not.toContain("Hiddenmaritalvalue");
    expect(body).not.toContain("22222222-2222-4222-8222-222222222222");

    // What the page shows does not change: the name is there, the three are not.
    await page.goto(`/r/${shareId}`);
    await expect(page.getByRole("heading", { name: "E2E Hidden Fields" })).toBeVisible();
  });
});

// Spec 0009, AC-7: the full read is cached, keyed by the resume id and
// updatedAt, behind a live gate. A page already in the cache must still
// 404 on the very next request once sharing, archive or expiry says so, and
// an edit (which bumps updatedAt) must show on the next load.
test.describe("cached share page", () => {
  test.beforeAll(connectAccounts);
  test.afterAll(disconnectAccounts);

  async function sharedResume(label: string) {
    const account = await createAccount(label);
    const shareId = `e2ecache${randomBytes(6).toString("hex")}`;
    const resume = await ResumeModel.create({
      userId: account.id,
      name: "Cached Share Resume",
      templateId: "minimal",
      personalDetails: { fullName: "E2E Cached Before" },
      shareId,
      sharingEnabled: true,
      shareExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    return { id: resume._id, shareId };
  }

  async function warm(request: import("@playwright/test").APIRequestContext, shareId: string) {
    // Twice: the second is served from the cache.
    for (let visit = 0; visit < 2; visit += 1) {
      const response = await request.get(`/r/${shareId}`);
      expect(response.status()).toBe(200);
      expect(await response.text()).toContain("E2E Cached Before");
    }
  }

  const killSwitches: [string, Record<string, unknown>][] = [
    ["turning sharing off", { sharingEnabled: false }],
    ["archiving", { archivedAt: new Date() }],
    ["passing the expiry", { shareExpiresAt: new Date(Date.now() - 1000) }],
  ];

  for (const [what, change] of killSwitches) {
    test(`${what} 404s a cached page on the next request`, async ({ page, request }) => {
      const { id, shareId } = await sharedResume("share-cache-gate");
      await warm(request, shareId);

      await ResumeModel.updateOne({ _id: id }, { $set: change });

      // The page streams inside Suspense, so the status is already 200 when
      // notFound() runs; the not found page is what proves the gate.
      await page.goto(`/r/${shareId}`);
      await expect(
        page.getByRole("heading", { name: "This page didn't make the cut" }),
      ).toBeVisible();
      await expect(page.getByText("E2E Cached Before")).toHaveCount(0);
    });
  }

  test("an edit shows on the next load of a cached page", async ({ request }) => {
    const { id, shareId } = await sharedResume("share-cache-edit");
    await warm(request, shareId);

    // Mongoose timestamps bump updatedAt, so the cache key changes.
    await ResumeModel.updateOne(
      { _id: id },
      { $set: { "personalDetails.fullName": "E2E Cached After" } },
    );

    const body = await (await request.get(`/r/${shareId}`)).text();
    expect(body).toContain("E2E Cached After");
    expect(body).not.toContain("E2E Cached Before");
  });
});
