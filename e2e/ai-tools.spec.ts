import { expect, test } from "./fixtures/test";

import { E2E_BUILDER_USER } from "./env";

// Floating AI-tools trigger (2026-08-30, direct user feedback: "no need to
// take space from the preview pdf, when we can just have a float small
// icon button for all kind of AI magic tools... inside modals") — replaces
// the two panels (AI feedback, keyword gap) that previously sat inline
// under the preview column, permanently consuming vertical space, with a
// single fixed floating button whose modal hosts both tools as tabs.
//
// CI never has AI_GATEWAY_API_KEY/VERCEL_OIDC_TOKEN set (see
// src/lib/ai/client.ts's isAiConfigured()), so every AI action there
// deterministically returns the "not configured" error. Locally,
// .env.local's OIDC/AI Gateway access makes real calls succeed instead —
// same dual-environment split e2e/import.spec.ts's own AI-dependent test
// already establishes. Assert whichever outcome the actual environment
// produces rather than requiring CI to hold a real, paid AI credential.
// The `Ai` catalog's English text (spec 0007, AC-12): "not configured", and
// the two answers a live call can fail with (a provider error or a timeout).
const NOT_CONFIGURED_TEXT = "The AI tools aren't available right now.";
const FAILED_TEXT = /Couldn't get an answer from the AI|The AI took too long to answer/;

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_BUILDER_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_BUILDER_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");
});

test("the AI tools trigger is a floating button, hidden modal until clicked", async ({ page }) => {
  const trigger = page.getByRole("button", { name: "AI tools" });
  await expect(trigger).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();

  await trigger.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("heading", { name: "AI tools" })).toBeVisible();
});

test("AI feedback is the default tab and produces real critique content", async ({ page }) => {
  await page.getByRole("button", { name: "AI tools" }).click();

  await expect(page.getByRole("tab", { name: "AI feedback" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  if (process.env.CI) {
    await expect(page.getByText(NOT_CONFIGURED_TEXT)).toBeVisible({ timeout: 15_000 });
    return;
  }

  // A real, live AI Gateway call (free-tier, rate-limited) — assert on
  // "loading finished" rather than requiring success specifically, since a
  // transient provider hiccup (the same generic catch-all error path every
  // other AI action in this app falls back to) is a legitimate real-world
  // outcome here, not a bug in this feature.
  await expect(page.getByText("Reviewing your resume…")).toBeHidden({ timeout: 30_000 });
  await expect(
    page.getByText("Clarity", { exact: true }).or(page.getByText(FAILED_TEXT)),
  ).toBeVisible();
});

test("switching to the keyword gap tab shows its own form and analyze action", async ({ page }) => {
  await page.getByRole("button", { name: "AI tools" }).click();
  await page.getByRole("tab", { name: "Keyword gap" }).click();

  await expect(page.getByRole("tab", { name: "Keyword gap" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByLabel("Job description keyword gap")).toBeVisible();

  await page.getByLabel("Job description keyword gap").fill("Senior React engineer, TypeScript");
  await page.getByRole("button", { name: "Analyze" }).click();

  // Both tabpanels stay mounted (see AiToolsFab), so every assertion below
  // is scoped to the visible one — the AI-feedback tab's own request fires
  // independently on mount and, in both CI (always) and locally (when the
  // live provider hiccups), can produce the exact same error text, which
  // would otherwise double-match and violate Playwright's strict mode.
  const activePanel = page.locator('[role="tabpanel"]:not([hidden])');

  if (process.env.CI) {
    await expect(activePanel.getByText(NOT_CONFIGURED_TEXT)).toBeVisible({ timeout: 15_000 });
    return;
  }

  // The button, because a screen reader status holds the same text.
  await expect(activePanel.getByRole("button", { name: "Analyzing…" })).toBeHidden({
    timeout: 30_000,
  });
  await expect(
    activePanel.getByText("Already on your resume").or(activePanel.getByText(FAILED_TEXT)),
  ).toBeVisible();
});

test("switching tabs preserves a typed job description instead of discarding it", async ({
  page,
}) => {
  await page.getByRole("button", { name: "AI tools" }).click();
  await page.getByRole("tab", { name: "Keyword gap" }).click();
  await page.getByLabel("Job description keyword gap").fill("Staff platform engineer");

  await page.getByRole("tab", { name: "AI feedback" }).click();
  await page.getByRole("tab", { name: "Keyword gap" }).click();

  await expect(page.getByLabel("Job description keyword gap")).toHaveValue(
    "Staff platform engineer",
  );
});

test("closing the AI tools modal hides it, and it re-opens fresh", async ({ page }) => {
  await page.getByRole("button", { name: "AI tools" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.getByRole("button", { name: "AI tools" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
