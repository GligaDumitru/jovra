import path from "node:path";

import { expect, test } from "@playwright/test";

import { E2E_DASHBOARD_USER } from "./env";

const SAMPLE_RESUME_PDF = path.join(__dirname, "fixtures", "sample-resume.pdf");

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_DASHBOARD_USER.email);
  await page.getByLabel("Password").fill(E2E_DASHBOARD_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/dashboard");
});

test("the Import from PDF dialog opens, shows the chosen file, and can be canceled", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Import from PDF" }).click();
  await expect(page.getByRole("heading", { name: "Import from PDF" })).toBeVisible();

  await page.getByLabel("Choose resume PDF file").setInputFiles(SAMPLE_RESUME_PDF);
  await expect(page.getByText("sample-resume.pdf")).toBeVisible();

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Import from PDF" })).not.toBeVisible();
});

test("uploading a non-PDF file is rejected with a clear error", async ({ page }) => {
  await page.getByRole("button", { name: "Import from PDF" }).click();

  // setInputFiles bypasses the input's accept="application/pdf" filter (a
  // real browser's file picker enforces that; Playwright's API doesn't
  // have to) — this is what actually exercises the server-side MIME check
  // in importResumeFromPdfAction, not just the client-side hint.
  await page.getByLabel("Choose resume PDF file").setInputFiles({
    name: "not-a-resume.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("this is not a pdf"),
  });
  await page.getByRole("button", { name: "Import", exact: true }).click();

  await expect(page.getByText("That file isn't a PDF")).toBeVisible();
  // Rejected client-side by the server action before any AI call — no
  // navigation should have happened either way.
  await expect(page).toHaveURL("/dashboard");
});

test("importing a real resume PDF creates a new resume with the extracted content", async ({
  page,
}) => {
  // Playwright's default per-test timeout (30s) doesn't leave enough room
  // for the retry loop below (up to 3 attempts, each with its own 30s
  // wait on a real live AI Gateway call) — a real bug found the hard way:
  // without this, a mid-retry timeout tears down the page/context, and the
  // catch block's own page.getByText(...).isVisible() call then throws
  // "Target page, context or browser has been closed" instead of the
  // actual underlying error.
  test.setTimeout(120_000);

  const initialCount = await page.getByLabel(/^Rename /).count();

  await page.getByRole("button", { name: "Import from PDF" }).click();
  await page.getByLabel("Choose resume PDF file").setInputFiles(SAMPLE_RESUME_PDF);

  // A real AI Gateway call (structured extraction from the uploaded PDF) —
  // locally, .env.local's OIDC/AI Gateway access lets this succeed for
  // real; CI has no AI credentials configured (same as every other
  // AI-dependent feature in this app — see e2e/auth.spec.ts's own
  // registration-email test for the identical precedent), so it resolves
  // to the graceful "not configured" error instead. Assert whichever
  // outcome the actual environment produces, rather than requiring CI to
  // hold a real, paid AI credential.
  if (process.env.CI) {
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByText("AI features aren't configured")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page).toHaveURL("/dashboard");
    return;
  }

  // Locally this hits the live, free-tier AI Gateway — a transient provider
  // hiccup (importResumeFromPdfAction's own generic catch-all around its
  // generateObject call — "Couldn't read that PDF...", confirmed by reading
  // resume-import.ts directly, not guessed) is a real environment
  // condition, not a bug in this feature, and was previously an
  // intermittent false failure here. Retry the actual action rather than
  // accepting that flake: the dialog keeps the already-chosen file selected
  // after an error (import-resume-dialog.tsx's `file` state is only
  // cleared on Cancel), so re-clicking Import re-sends the same upload with
  // no re-selection needed.
  const TRANSIENT_ERROR = "Couldn't read that PDF";
  const MAX_ATTEMPTS = 3;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    await page.getByRole("button", { name: "Import", exact: true }).click();
    try {
      await expect(page).toHaveURL(/\/builder\/[a-f0-9]{24}/, { timeout: 30_000 });
      break;
    } catch (waitError) {
      const transientErrorShown = await page.getByText(TRANSIENT_ERROR).isVisible();
      if (!transientErrorShown || attempt === MAX_ATTEMPTS) {
        throw waitError;
      }
    }
  }

  // The extraction should have found the seeded fixture's real content —
  // full name in Personal details, the most recent employer in Employment,
  // and the one certification as its own custom section.
  await expect(page.getByLabel("Full name")).toHaveValue(/Jordan/);
  await expect(page.getByText("Northwind Analytics").first()).toBeVisible();
  await expect(page.getByText(/Certified Usability Analyst|Certifications/).first()).toBeVisible();

  // The fixture's employment descriptions are real bullet lists — the
  // extraction must preserve that as real <li> markup (rendered rich
  // text), not flatten it into plain paragraph text.
  await expect(page.locator(".entry-desc li").first()).toBeVisible();

  await page.goto("/dashboard");
  await expect(page.getByLabel(/^Rename /)).toHaveCount(initialCount + 1);
});
