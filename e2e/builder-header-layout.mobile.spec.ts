import { expect, test } from "./fixtures/test";

import { E2E_MOBILE_USER } from "./env";

// Spec 0012, AC-8: the builder's mobile header and section nav. Read only,
// so it shares E2E_MOBILE_USER with builder-mobile.mobile.spec.ts.
test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_MOBILE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_MOBILE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
});

// en and ro carry the longest "My resumes" and tab labels.
const MY_RESUMES = { en: "My resumes", ro: "CV-urile mele" } as const;

// Phone widths (two row header below `sm`) in both locales, plus 640px in ro:
// the first one row width, where ro's tabs are tightest.
const CASES = [
  ...(["en", "ro"] as const).flatMap((locale) =>
    [320, 375, 414].map((width) => ({ locale, width })),
  ),
  { locale: "ro" as const, width: 640 },
];

for (const { locale, width } of CASES) {
  test(`the header fits at ${width}px in ${locale}: My resumes clears the Edit tab, nothing scrolls sideways`, async ({
    page,
    baseURL,
  }) => {
    await page.context().addCookies([{ name: "locale", value: locale, url: baseURL! }]);
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/builder");
    await expect(page.locator("[data-builder-ready]").first()).toBeAttached();

    const myResumes = page.getByRole("link", { name: MY_RESUMES[locale], exact: true });
    const editTab = page.locator('a[href$="?tab=edit"]');
    await expect(myResumes).toBeVisible();
    await expect(editTab).toBeVisible();

    const a = (await myResumes.boundingBox())!;
    const b = (await editTab.boundingBox())!;
    const overlaps =
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    expect(overlaps, `My resumes ${JSON.stringify(a)} vs Edit ${JSON.stringify(b)}`).toBe(false);

    // The tabs used to push past the screen edge in es, fr and ro.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("the Edit tab barely shifts through load and startup", async ({ page }) => {
  // /builder redirects to the resume's own URL on the client once streaming
  // has started, so learn that URL first and open it directly below.
  await page.goto("/builder");
  await expect(page).toHaveURL(/\/builder\/[^/?]+/);
  const builderUrl = page.url();

  // Hold every client chunk so the server HTML paints first, the way a slow
  // phone sees it. Without this a local build starts up before the first
  // paint, and shifts before the first paint are not reported at all.
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/chunks\/.+\.js/, async (route) => {
    await released;
    await route.continue();
  });
  await page.goto(builderUrl, { waitUntil: "domcontentloaded" });
  await expect(page.getByLabel("Full name")).toBeVisible();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );

  release();
  await expect(page.locator("[data-builder-ready]").first()).toBeAttached();
  // Startup work (autosave hooks, the collapse state, fonts) lands in the
  // frames right after hydration; give it a moment before reading.
  await page.waitForTimeout(1_000);

  // `buffered: true` replays every entry since navigation. Only shifts whose
  // moved nodes sit in the builder (the header bar's fieldset or <main>)
  // count; the site header is outside this spec.
  const shift = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let total = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
            sources: { node: Node | null }[];
          })[]) {
            if (entry.hadRecentInput) continue;
            const inBuilder = entry.sources.some((source) => {
              const node = source.node;
              const element = node instanceof Element ? node : node?.parentElement;
              return Boolean(element?.closest("main, fieldset"));
            });
            if (inBuilder) total += entry.value;
          }
          resolve(total);
        }).observe({ type: "layout-shift", buffered: true });
        // No entries at all: the callback never fires.
        setTimeout(() => resolve(total), 500);
      }),
  );

  expect(shift).toBeLessThan(0.01);
});
