import path from "node:path";

import { expect, test } from "@playwright/test";

import { E2E_TEST_USER } from "./env";

const SAMPLE_RESUME_PDF = path.join(__dirname, "fixtures", "sample-resume.pdf");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("the Upload my CV modal requires both a file and an email, and can be canceled", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Upload my CV" }).click();
  await expect(page.getByRole("heading", { name: "Upload resume" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Improve my resume" })).toBeDisabled();

  await page.getByLabel("Choose resume file").setInputFiles(SAMPLE_RESUME_PDF);
  await expect(page.getByRole("button", { name: "Improve my resume" })).toBeDisabled();

  await page.getByLabel("Please share your email address to continue").fill("someone@jovra.test");
  await expect(page.getByRole("button", { name: "Improve my resume" })).toBeEnabled();

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { name: "Upload resume" })).not.toBeVisible();
});

test("a file that isn't PDF or DOCX is rejected before any AI call", async ({ page }) => {
  await page.getByRole("button", { name: "Upload my CV" }).click();

  // setInputFiles bypasses the input's accept="..." filter (a real
  // browser's file picker enforces that; Playwright's API doesn't have
  // to) — this is what actually exercises the server-side MIME check in
  // uploadCvAction, not just the client-side hint.
  await page.getByLabel("Choose resume file").setInputFiles({
    name: "not-a-resume.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("this is not a resume"),
  });
  await page.getByLabel("Please share your email address to continue").fill("someone@jovra.test");
  await page.getByRole("button", { name: "Improve my resume" }).click();

  await expect(page.getByText("isn't a PDF or DOCX")).toBeVisible();
  await expect(page).toHaveURL("/");
});

test("uploading a real resume claims a new email and lands signed in on the new resume; an existing email is rejected", async ({
  page,
}) => {
  // Same real-live-AI-Gateway-call reasoning as e2e/import.spec.ts's own
  // "importing a real resume PDF" test — locally this hits the real
  // Gateway, CI has no AI credentials configured and resolves to the
  // graceful "not configured" error instead (checked before uploadCvAction
  // ever touches claimEmail, so neither branch below mutates the DB in
  // CI). Assert whichever outcome the actual environment produces.
  test.setTimeout(120_000);

  const uniqueEmail = `e2e-upload-cv-${Date.now()}@jovra.test`;

  await page.getByRole("button", { name: "Upload my CV" }).click();
  await page.getByLabel("Choose resume file").setInputFiles(SAMPLE_RESUME_PDF);
  await page.getByLabel("Please share your email address to continue").fill(uniqueEmail);
  await page.getByRole("button", { name: "Improve my resume" }).click();

  if (process.env.CI) {
    await expect(page.getByText("AI features aren't configured")).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL("/");
  } else {
    await expect(page).toHaveURL(/\/builder\/[a-f0-9]+$/, { timeout: 30_000 });
    await expect(page.getByLabel("Full name")).toHaveValue(/Jordan/);
  }

  // A separate, signed-out visit: the happy path above leaves the visitor
  // signed in, and the homepage then offers the dashboard's import instead.
  await page.context().clearCookies();
  await page.goto("/");
  await page.getByRole("button", { name: "Upload my CV" }).click();
  await page.getByLabel("Choose resume file").setInputFiles(SAMPLE_RESUME_PDF);
  await page.getByLabel("Please share your email address to continue").fill(E2E_TEST_USER.email);
  await page.getByRole("button", { name: "Improve my resume" }).click();

  if (process.env.CI) {
    await expect(page.getByText("AI features aren't configured")).toBeVisible({ timeout: 15_000 });
  } else {
    await expect(
      page.getByText("A user with the email address provided already exists!"),
    ).toBeVisible({ timeout: 30_000 });
  }
  await expect(page).toHaveURL("/");
});
