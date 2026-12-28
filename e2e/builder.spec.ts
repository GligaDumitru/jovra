import { randomUUID } from "node:crypto";

import { expect, test, type Locator, type Page } from "./fixtures/test";

import { E2E_BUILDER_USER, E2E_REORDER_USER, E2E_SHARE_USER, HAS_BLOB_TOKEN } from "./env";
import { expectLiveEditor } from "./fixtures/editor";

// dnd-kit's keyboard sensor synchronously updates an aria-live="assertive"
// status region every time an arrow-key press registers a new collision
// target (@dnd-kit/core's defaultAnnouncements.onDragOver: "Draggable item
// {id} was moved over droppable area {id}.") — reading that real internal
// signal (not a blind wait) is what pressArrowDownUntilMoved below uses to
// detect an actual move, and what performKeyboardMove's retry loop is
// checking against, rather than trusting any fixed number of presses or a
// fixed delay to have landed correctly.

// dnd-kit's default sortable coordinate getter moves the virtual drag
// position by the *dragged element's own rendered height* per arrow press
// (confirmed directly, not assumed) — a single ArrowDown only lands on the
// very next droppable when that height happens to fall in a fairly narrow
// "just right" range: too tall (many accumulated entries) or too short (a
// completely empty section) both produce a no-op, since the increment
// either overshoots past the target or never leaves the dragged item's own
// starting rect. There is no reliable fixed content size that avoids this
// for every section shape, so this presses ArrowDown repeatedly — reading
// dnd-kit's own live-region announcement after each press ("Draggable item
// {active} was moved over droppable area {over}.", @dnd-kit/core's default
// announcements) to detect the *first* real transition (over !== active) —
// rather than assuming one press is enough. The first transition is the
// immediately-adjacent item by construction of a top-to-bottom sweep, so
// this still reliably lands one position down, regardless of exact height.
//
// Picking an item up already announces it as moved over *itself*, so the
// locator below only matches two different ids. Matching any "was moved
// over" text let the wait pass at once on that first announcement: on a
// slow runner all six presses fired within about 100ms, before dnd-kit had
// handled the first, and the item was dropped back where it started.
async function pressArrowDownUntilMoved(page: Page, maxPresses = 6): Promise<boolean> {
  const movedAnnouncement = page
    .getByRole("status")
    .filter({ hasText: /Draggable item (\S+) was moved over droppable area (?!\1\.)/ });
  for (let i = 0; i < maxPresses; i++) {
    await page.keyboard.press("ArrowDown");
    try {
      await expect(movedAnnouncement).toBeVisible({ timeout: 1_500 });
      return true;
    } catch {
      // This press was a no-op; try the next one.
    }
  }
  return false;
}

// Returns false (never throws) on any failure within the cycle itself —
// including dnd-kit occasionally leaving isDragging stuck true after the
// drop keypress. Either failure mode presses Escape before returning,
// dnd-kit's own documented cancel key (KeyboardSensor's default
// `cancel: [Escape]`, confirmed in @dnd-kit/core's source) — this
// guarantees a clean, non-dragging state before the caller's next retry
// attempt, rather than risking a second pick-up landing on an already-
// stuck sensor.
async function performKeyboardMove(page: Page, dragHandle: Locator): Promise<boolean> {
  const draggedBlock = dragHandle.locator("../..");
  await dragHandle.focus();
  await expect(dragHandle).toBeFocused();
  await page.keyboard.press("Space");
  try {
    await expect(draggedBlock).toHaveClass(/opacity-50/, { timeout: 3_000 });
  } catch {
    await page.keyboard.press("Escape");
    return false;
  }
  const actuallyMoved = await pressArrowDownUntilMoved(page);
  await page.keyboard.press("Space");
  try {
    await expect(draggedBlock).not.toHaveClass(/opacity-50/, { timeout: 3_000 });
  } catch {
    await page.keyboard.press("Escape");
    return false;
  }
  return actuallyMoved;
}

test.beforeEach(async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_BUILDER_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_BUILDER_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");
  // goto() returns on the first document, but a signed in user is then sent on
  // to their resume's own address. A test that navigates before that lands has
  // its navigation aborted. The builder stays locked until it has started up,
  // then marks itself with data-builder-ready (spec 0012, AC-6).
  await expect(page).toHaveURL(/\/builder\/[a-f0-9]+$/);
  await expect(page.locator("[data-builder-ready]").first()).toBeAttached();
});

test("editing personal details updates the live preview immediately", async ({ page }) => {
  await page.getByLabel("Full name").fill("Ada Lovelace");
  await page.getByLabel("Headline").fill("Analytical Engine Enthusiast");

  await expect(page.getByRole("heading", { name: "Ada Lovelace" })).toBeVisible();
});

// PhoneInput (top-50-country select + local number field) composes both
// into personalDetails.phone's own single stored string — the preview and
// a reload both have to reflect the *composed* value, not just the raw
// digits typed into the number field, since that's the one thing every
// downstream consumer (preview/export/AI) still reads.
test("selecting a phone country code composes the dial code into the preview, and it persists", async ({
  page,
}) => {
  await page.getByLabel("Phone", { exact: true }).fill("712345678");
  await page.getByRole("combobox", { name: "Phone country code" }).click();

  // Wait for the actual save round-trip, not a blind reload — same
  // reasoning as the document-rename test elsewhere in this file (Epic 15):
  // reloading before the 800ms autosave debounce fires would just read
  // back the pre-edit value and falsely look like a persistence bug.
  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await page.getByRole("option", { name: "Romania (+40)" }).click();
  await saved;

  await expect(page.locator(".resume-sheet .contact")).toContainText("+40 712345678");

  await page.reload();
  await expect(page.getByRole("combobox", { name: "Phone country code" })).toContainText("+40");
  await expect(page.getByLabel("Phone", { exact: true })).toHaveValue("712345678");
  await expect(page.locator(".resume-sheet .contact")).toContainText("+40 712345678");
});

// Epic 10 — real Vercel Blob upload + sharp reencode + template render, not
// mocked: setInputFiles gives the hidden file input a real PNG (reusing the
// app's own apple-icon.png as a fixture rather than adding a new binary),
// react-easy-crop's default crop (full image, centered, zoom 1) is accepted
// as-is by clicking straight to "Save photo" — no drag gesture needed, since
// onCropComplete already fires once the image finishes loading into the
// cropper. Removes the photo again at the end so repeated local runs
// against this shared seeded document don't leak blobs across runs (CI's
// throwaway container doesn't have this concern, but local Atlas-backed
// runs do — the same class of issue Epic 14's own memory note documents).
//
// Deliberately its own login (E2E_SHARE_USER), not the shared beforeEach's
// builder-user session: uploadPhotoAction writes personalDetails.photo
// immediately via a scoped dot-path $set, but every *other* builder.spec.ts
// test's regular debounced autosave does a full-object $set of the whole
// personalDetails subdocument from its own local form snapshot — which
// doesn't know about a photo some other concurrently-running test just
// wrote, and so overwrites it back to null. Confirmed for real: this test
// originally ran on the shared builder-user account and intermittently
// failed its own "persists across reload" assertion under fullyParallel,
// clobbered by an unrelated concurrent test typing into some other
// personal-details field. E2E_SHARE_USER's resume has no other test ever
// re-saving personalDetails after global-setup seeds it, so there's
// nothing left to race — same reasoning as the DOCX-404 test below.
test("uploading a photo shows it in the live preview and persists across reload", async ({
  page,
}) => {
  // The only spec that stores a real blob, so the only one that needs the
  // credential — see HAS_BLOB_TOKEN in env.ts for why a Dependabot run
  // never has it.
  test.skip(
    !HAS_BLOB_TOKEN,
    "needs a real BLOB_READ_WRITE_TOKEN, which Dependabot-triggered runs never receive",
  );

  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_SHARE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_SHARE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");

  // Waiting for a real signal that hydration has settled, not a blind
  // timeout: setInputFiles can succeed against the file input before
  // React has actually attached its onChange handler, since the element
  // exists in the server-rendered HTML before hydration completes.
  await expect(page.getByRole("button", { name: "Upload photo" })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles("src/app/apple-icon.png");
  await expect(page.getByText("Adjust your photo")).toBeVisible();

  // This test used to block every Dependabot PR intermittently, failing on
  // "Change photo" *after* the dialog had already closed — three times in
  // a row (CI runs with retries: 2), then passing outright on the next
  // run. Two causes fitted that shape and nothing on screen told them
  // apart, because a failed upload closed the dialog exactly as a
  // successful one did. Both are now addressed at the source: the dialog
  // stays open and reports the message when the upload fails
  // (photo-upload-dialog.tsx), so a closed dialog means success and
  // nothing else; and waiting on the action's own round-trip below
  // removes the race with its duration.
  const photoSaved = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().startsWith(new URL(page.url()).origin + "/builder") &&
      response.status() === 200,
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: "Save photo" }).click();
  await photoSaved;
  await expect(page.getByRole("dialog")).toBeHidden({ timeout: 10_000 });

  // Belt and braces for the remove path, which has no dialog of its own
  // and still reports into the field. Scoped to the <p role="alert"> that
  // renders it — getByRole("alert") alone also matches Next's
  // always-present empty route announcer.
  await expect(page.locator('p[role="alert"]')).toBeHidden();
  await expect(page.getByRole("button", { name: "Change photo" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator(".resume-sheet .avatar img")).toBeVisible({ timeout: 15_000 });

  await page.reload();
  await expect(page.getByRole("button", { name: "Change photo" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator(".resume-sheet .avatar img")).toBeVisible({ timeout: 15_000 });

  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByRole("button", { name: "Upload photo" })).toBeVisible();
  await expect(page.locator(".resume-sheet .avatar img")).toBeHidden();
});

test("renaming the document persists, and Customize is reachable via the tab switcher", async ({
  page,
}) => {
  // Wait on the actual Server Action network round-trip landing, not the
  // "Saved" toast text — that toast is shared across every autosave call
  // site on the page (Epic 18) and auto-dismisses after 1.5s, so polling
  // for its text is a race against both other fields' saves and its own
  // exit animation. The POST response is the one signal that unambiguously
  // means *this* save reached the server before we reload.
  // The document name renders as plain text by default — a hover-revealed
  // pencil affordance on the same button is what switches it into an
  // editable input (docs: builder-header-bar.tsx), not an always-editable
  // field.
  await page
    .getByRole("button", { name: /^Rename /, exact: false })
    .first()
    .click();

  const nameSaved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
    { timeout: 10_000 },
  );
  await page.getByLabel("Document name").fill("My Custom Resume");
  await page.getByLabel("Document name").blur();
  await nameSaved;

  await page.getByRole("link", { name: "Customize" }).click();
  await expect(page).toHaveURL(/tab=customize/);
  // Epic 8a: Customize's "Template & Colors" sub-tab is real content now,
  // not the placeholder this test originally asserted on.
  await expect(page.getByRole("button", { name: "Template & Colors" })).toBeVisible();
  // Edit tab's content (including Personal Details) is unmounted, not
  // hidden, while Customize is active.
  await expect(page.getByLabel("Full name")).toBeHidden();
  // Navbar reorg, direct user feedback: Expand-all/Collapse-all and Cover
  // letter only apply to the Edit tab's collapsible sections — they're
  // conditionally rendered in the centered navbar group, not present at
  // all while Customize is active.
  await expect(page.getByRole("button", { name: /Collapse all|Expand all/ })).toBeHidden();
  await expect(page.getByRole("button", { name: "Cover letter" })).toBeHidden();

  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page).toHaveURL(/tab=edit/);
  await expect(page.getByLabel("Full name")).toBeVisible();
  await expect(page.getByRole("button", { name: /Collapse all|Expand all/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cover letter" })).toBeVisible();

  // Query-param-backed, not plain component state — a reload shouldn't
  // silently drop the rename back to the default. Reload lands back in
  // the default (non-editing) display state, so assert the rendered text,
  // not an input value.
  await page.reload();
  await expect(page.getByRole("button", { name: "Rename My Custom Resume" })).toBeVisible({
    timeout: 10_000,
  });
});

// Epic 8a: accent color picking, filter chips, and template selection all
// live under Customize > Template & Colors now, not the Edit tab.
test("picking an accent color and a template both persist across reload", async ({ page }) => {
  await page.getByRole("link", { name: "Customize" }).click();
  await expect(page.getByRole("button", { name: "Template & Colors" })).toBeVisible();

  const colorSaved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await page.getByRole("button", { name: "Accent color #2563eb" }).click();
  await colorSaved;
  await expect(page.getByRole("button", { name: "Accent color #2563eb" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  const templateSaved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await page.getByRole("button", { name: "Classic" }).click();
  await templateSaved;

  await page.reload();
  await page.getByRole("link", { name: "Customize" }).click();
  await expect(page.getByRole("button", { name: "Accent color #2563eb" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Classic" })).toHaveClass(/border-primary/);
});

// Filter chips are real capability filters (template-metadata.ts), not
// decorative. "DOCX" matches exactly Minimal now (Epic 11 scoped DOCX
// export to that one template only, per the backlog's own "a broken
// auto-generated DOCX is worse than honestly not offering one" stance).
// "Two column" matches Essential plus every other two-column template
// added since (Professional, and the resume.io-survey templates —
// Ledger, Atelier, Confetti) — this test only asserts Essential shows
// under the filter and Minimal doesn't, not that Essential is the sole
// result, so it stays correct as that set grows. "With photo" used to be
// this test's other discriminating chip, removed once Epic 10 gave every
// template a real photo slot (see template-metadata.ts's own comment on
// why a capability every template shares no longer gets a filter chip).
test("template filter chips actually filter the gallery", async ({ page }) => {
  await page.getByRole("link", { name: "Customize" }).click();
  await expect(page.getByRole("button", { name: "Minimal" })).toBeVisible();

  await page.getByRole("button", { name: "Two column", exact: true }).click();
  await expect(page.getByRole("button", { name: "Essential" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Minimal" })).toBeHidden();

  await page.getByRole("button", { name: "DOCX", exact: true }).click();
  await expect(page.getByRole("button", { name: "Minimal" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Essential" })).toBeHidden();

  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.getByRole("button", { name: "Minimal" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Essential" })).toBeVisible();
});

// Epic 14 — the Essential template's own two-column CSS Grid layout (no
// per-template JSX branching, per resume-preview.tsx's own invariant —
// see template-styles.ts) plus the new Languages section and per-skill
// proficiency bar, all of which are shared across every template's data
// model even though only Essential ever renders a visible bar.
test("selecting Essential applies its two-column layout, and a language's proficiency level persists", async ({
  page,
}) => {
  await page.getByRole("link", { name: "Customize" }).click();
  const templateSaved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await page.getByRole("button", { name: "Essential" }).click();
  await templateSaved;

  const preview = page.locator('.resume-sheet[data-template="essential"]').last();
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((el) => getComputedStyle(el).gridTemplateColumns))
    .toMatch(/\S+ \S+/);

  // Randomized name — this is a shared, unisolated seeded document
  // (see this file's other tests), and a fixed name would collide with a
  // leftover entry (and its already-set level) from a prior run.
  const languageName = `Lang-${crypto.randomUUID().slice(0, 8)}`;
  await page.getByRole("link", { name: "Edit" }).click();
  await page.getByPlaceholder("e.g. Spanish").fill(languageName);
  await page.getByPlaceholder("e.g. Spanish").press("Enter");

  // resume.io-style redesign (2026-08-30): level picks from a real
  // dropdown now (ProficiencyLevelSelect), not a row of tiny dots — the
  // trigger's own aria-label is "<language name> level".
  const levelSelect = page.getByLabel(`${languageName} level`);
  const languageSaved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await levelSelect.click();
  await page.getByRole("option", { name: "Experienced" }).click();
  await languageSaved;
  await expect(levelSelect).toHaveText(/Experienced/);

  await expect(preview.getByText(languageName)).toBeVisible();
  await expect(preview.locator('.level-bar[data-level="4"]')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel(`${languageName} level`)).toHaveText(/Experienced/);
});

// Pixel-matched to the user's own reference résumé PDF (design-reference/
// Gliga_Dumitru_-_Senior_Software_Engineer-3.pdf, kept locally, never
// committed) — a left sidebar with a bordered name box, individually
// labeled detail fields, a real clickable link list, and a dot-style
// proficiency rating, none of which any other template does.
test("selecting Professional applies its bordered-name layout, labeled detail fields, a real link, and dot-style proficiency", async ({
  page,
}) => {
  await page.getByRole("link", { name: "Customize" }).click();
  const templateSaved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await page.getByRole("button", { name: "Professional" }).click();
  await templateSaved;

  const preview = page.locator('.resume-sheet[data-template="professional"]').last();
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((el) => getComputedStyle(el).gridTemplateColumns))
    .toMatch(/\S+ \S+/);
  // The bordered name box — no other template puts a border on <h1> at all
  // (confirmed by reading every other template's own CSS block).
  await expect
    .poll(() => preview.locator("h1").evaluate((el) => getComputedStyle(el).borderStyle))
    .toBe("solid");

  await page.getByRole("link", { name: "Edit" }).click();

  // Detail fields render as individually labeled rows only on this
  // template — every other template folds email/phone/etc. into one flat
  // "·"-joined .contact line with no per-field label anywhere.
  const emailSaved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await page.getByLabel("Email").fill("professional-test@example.com");
  await page.getByLabel("Full name").click();
  await emailSaved;
  // Scoped to .detail-value/.detail-label specifically, not a bare
  // getByText — the hidden flat .contact line (kept in the DOM, never
  // rendered on this template) contains the same email text, which a
  // broader locator would double-match even though it isn't visible.
  await expect(
    preview.locator(".detail-value", { hasText: "professional-test@example.com" }),
  ).toBeVisible();
  await expect(preview.locator(".detail-label", { hasText: "Email" })).toBeVisible();

  // Links render as a real clickable <a href> here — the shared .contact
  // line every other template uses only ever lists a link's raw URL as
  // plain text, never an actual anchor.
  await page.getByRole("button", { name: "Add link" }).click();
  const handle = crypto.randomUUID().slice(0, 8);
  const linkUrl = `https://example.com/${handle}`;
  const linkLabel = `Link-${handle}`;
  await page.getByLabel("URL").last().fill(linkUrl);
  await page.getByLabel("Label (optional)").last().fill(linkLabel);
  await expect(preview.locator(".links-list-item", { hasText: linkLabel })).toHaveAttribute(
    "href",
    linkUrl,
  );

  // Dot-style proficiency indicator — a genuinely different visual
  // treatment from the shared dash design every other template uses, on
  // the exact same .level-bar/data-level element (same underlying data,
  // different rendering).
  const skillName = `Skill-${crypto.randomUUID().slice(0, 8)}`;
  const skillInput = page.getByPlaceholder("e.g. TypeScript");
  await skillInput.fill(skillName);
  await skillInput.press("Enter");
  await page.getByLabel(`${skillName} level`).click();
  await page.getByRole("option", { name: "Expert" }).click();
  await expect(preview.locator('[data-section="skills"] .level-bar[data-level="5"]')).toBeVisible();
});

// Epic 8b: font/line-height/font-size all live under Customize > Text,
// debounced through the same useAutosave the rest of the builder uses
// (not saved per-click like accent color/template) since the line-height
// control is a continuous slider.
test("text settings (font, line height, font size) persist and affect the live preview", async ({
  page,
}) => {
  await page.getByRole("link", { name: "Customize" }).click();
  await page.getByRole("button", { name: "Text", exact: true }).click();

  await page.getByLabel("Primary font").click();
  await page.getByRole("option", { name: "Lora" }).click();

  const lineHeightSlider = page.getByLabel("Line height");
  await lineHeightSlider.fill("160");

  await page.getByRole("button", { name: "L", exact: true }).click();

  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  // Blur to let the debounced autosave (800ms) fire and settle.
  await page.getByRole("button", { name: "Reset to template defaults" }).blur();
  await saved;

  // The simplest unambiguous proof the setting actually reached the
  // preview: the live sheet's own *inline* font-family (resume-preview.tsx
  // sets it directly, overriding the template's own CSS rule) references
  // Lora's CSS variable. Checking the specified value via .style, not
  // computed style (toHaveCSS) — the browser resolves var() references by
  // the time computed style is read, so the variable's *name* wouldn't be
  // visible there even though this assertion is about which font was
  // chosen, not what it visually renders as.
  const preview = page.locator(".resume-sheet").last();
  const inlineFontFamily = await preview.evaluate((el) => (el as HTMLElement).style.fontFamily);
  expect(inlineFontFamily).toContain("--font-resume-lora");

  await page.reload();
  await page.getByRole("link", { name: "Customize" }).click();
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await expect(page.getByLabel("Line height")).toHaveValue("160");
  await expect(page.getByRole("button", { name: "L", exact: true })).toHaveClass(/secondary/);
});

// Epic 8c: page format, date format, and margins/spacing all live under
// Customize > Layout, same debounced-autosave pattern as Text (8b).
test("layout settings (date format, margins) persist and affect the live preview", async ({
  page,
}) => {
  // A fresh entry with a known start date makes the date-format assertion
  // below deterministic, independent of whatever other tests have already
  // left in this shared seeded document.
  await page.getByRole("button", { name: "Add position" }).click();
  await page.getByLabel("Title").last().fill("Date Format Test");
  await page.getByLabel("Start").last().fill("2023-05");
  await page.getByRole("checkbox", { name: "Currently working here" }).last().check();

  await page.getByRole("link", { name: "Customize" }).click();
  await page.getByRole("button", { name: "Layout", exact: true }).click();

  await page.getByLabel("Format", { exact: true }).click();
  await page.getByRole("option", { name: "Letter (8.5” x 11”)" }).click();

  await page.getByLabel("Date format").click();
  await page.getByRole("option", { name: "Mar 2022" }).click();

  // The layout save itself: the job typed above is saved on this page too
  // (spec 0014, AC-7), and its response must not stand in for this one.
  const saved = page.waitForResponse(
    (response) =>
      response.status() === 200 &&
      /"marginTopBottom":1\b/.test(response.request().postData() ?? ""),
  );
  await page.getByLabel("Top & bottom").fill("1");

  await page.getByLabel("Top & bottom").blur();
  await saved;

  const preview = page.locator(".resume-sheet").last();
  await expect(preview).toContainText("May 2023 – Present");

  await page.reload();
  await page.getByRole("link", { name: "Customize" }).click();
  await page.getByRole("button", { name: "Layout", exact: true }).click();
  await expect(page.getByLabel("Format", { exact: true })).toContainText("Letter (8.5” x 11”)");
  await expect(page.getByLabel("Date format")).toContainText("Mar 2022");
  await expect(page.getByLabel("Top & bottom")).toHaveValue("1");
});

// Collapsing conditionally un-renders a section's form rather than hiding
// it with CSS (collapsible-section.tsx) — every form already pushes
// committed values up on each change, not just on blur, so this should be
// safe, but that's exactly the kind of assumption this project has been
// burned by before (the watch()-vs-useWatch() production bug). Proving it
// with a real test, not trusting it on faith.
test("collapsing a section doesn't lose in-progress typing", async ({ page }) => {
  await page.getByLabel("Headline").fill("Collapse Survives");

  await page.getByRole("button", { name: "Personal details" }).click();
  await expect(page.getByLabel("Headline")).toBeHidden();

  await page.getByRole("button", { name: "Personal details" }).click();
  await expect(page.getByLabel("Headline")).toHaveValue("Collapse Survives");
});

// A collapsed section used to always show its static help description too,
// taking up real vertical space for content nobody could act on while
// collapsed — it's now part of the expandable content itself, not chrome
// shown regardless of collapse state.
test("a section's description is hidden while collapsed, shown while expanded", async ({
  page,
}) => {
  const description = page.getByText(
    "Add your LinkedIn, portfolio, or any other link worth a click.",
  );
  await expect(description).toBeVisible();

  await page.getByRole("button", { name: "Links" }).click();
  await expect(description).toBeHidden();

  await page.getByRole("button", { name: "Links" }).click();
  await expect(description).toBeVisible();
});

// Entry-level collapse (Epic 17b) reuses the same CollapsibleSection
// mechanism as top-level sections, one level down — same "don't lose
// in-progress typing" discipline the comment above applies, proven
// separately here since it's a genuinely different DOM subtree.
test("collapsing an employment entry doesn't lose in-progress typing", async ({ page }) => {
  await page.getByRole("button", { name: "Add position" }).click();
  await page.getByLabel("Title").last().fill("Collapse Entry Survives");

  // The collapsed row's own summary label already reflects the title typed
  // just before collapsing (summarizePosition reads live useWatch state,
  // not a stale mount-time snapshot) — this same button is both the
  // collapse toggle and, once collapsed, the proof the value landed.
  const entryToggle = page.getByRole("button", { name: /Collapse Entry Survives/ });
  // Counted, not "none left": this account may hold other tests' entries.
  const titles = page.getByLabel("Title");
  const expanded = await titles.count();
  await entryToggle.click();
  await expect(titles).toHaveCount(expanded - 1);
  await expect(entryToggle).toBeVisible();

  await entryToggle.click();
  await expect(page.getByLabel("Title").last()).toHaveValue("Collapse Entry Survives");
});

// Own independent DndContext per section (Epic 17b) — entries within
// Employment reorder without touching Employment's own position among
// other top-level sections. Collapsed first: an expanded entry's full form
// makes it tall enough to reproduce the exact ArrowDown-overshoot flake
// documented above the section-level keyboard-reorder test; collapsing
// first keeps each row short, sidestepping that class of flake here too.
test("employment entries can be reordered with the keyboard, independent of section order", async ({
  page,
}) => {
  // Playwright's default per-test timeout (30s) doesn't leave enough room
  // for performKeyboardMove's retry loop below (up to 8 attempts) — a real
  // bug found the hard way: a mid-retry timeout tears down the page before
  // the loop can finish, surfacing as a browser-closed error instead of the
  // actual pass/fail result.
  test.setTimeout(90_000);

  // Unique per attempt: entries autosave to an account this file shares, so
  // a retry finds the failed attempt's entries still there.
  const attemptId = randomUUID().slice(0, 8);
  const secondRole = `Second ${attemptId} Role`;
  const thirdRole = `Third ${attemptId} Role`;

  await page.getByRole("button", { name: "Add position" }).click();
  await page.getByLabel("Title").last().fill(secondRole);
  await page.getByRole("button", { name: "Add position" }).click();
  await page.getByLabel("Title").last().fill(thirdRole);

  await page.getByRole("button", { name: secondRole }).click();
  await page.getByRole("button", { name: thirdRole }).click();

  // Header row = the collapsed entry's title button's own parent div (see
  // collapsible-section.tsx); the drag handle is a sibling inside that same
  // row, and SortableBlock's own root (where isDragging's opacity-50 class
  // actually lands) is one level up from there.
  const headerRow = page.getByRole("button", { name: secondRole }).locator("..");
  const dragHandle = headerRow.getByRole("button", { name: "Drag to reorder" });
  const entryTitles = page.getByRole("button", { name: /Role$/ });

  // Same reasoning as the section-order test below: dnd-kit moves by the
  // dragged element's own rendered height per arrow press, so the exact
  // index an entry lands on is measured geometry, not behaviour. What is
  // being tested is that the keyboard moved Second Role past Third Role.
  async function secondIsBelowThird() {
    const order = await entryTitles.allTextContents();
    const second = order.indexOf(secondRole);
    const third = order.indexOf(thirdRole);
    return second !== -1 && third !== -1 && third < second;
  }

  // See performKeyboardMove's own comment — retries the whole pick-up/move/
  // drop cycle against the real resulting order rather than trusting any
  // single attempt to have landed.
  //
  // The resulting order is the *only* success condition. Gating it behind
  // performKeyboardMove's own return value as well is what made this flaky
  // on CI: that return reports whether dnd-kit's live-region announcement
  // was observed within its 1.5s-per-press budget, and on a loaded runner a
  // move can land without the announcement being caught in time. The drop
  // still happened, so the next attempt moves the entry *again* — away from
  // the arrangement being asserted — and eight attempts can oscillate past
  // the budget. Reading the DOM order is both the thing under test and
  // immune to how fast the announcement arrived.
  let moved = false;
  for (let attempt = 1; attempt <= 8 && !moved; attempt++) {
    await performKeyboardMove(page, dragHandle);
    moved = await secondIsBelowThird();
  }
  expect(moved).toBe(true);
});

test("collapse all / expand all toggles every section at once", async ({ page }) => {
  const toggleAll = page.getByRole("button", { name: "Collapse all" });
  await toggleAll.click();

  await expect(page.getByLabel("Headline")).toBeHidden();
  await expect(page.getByRole("button", { name: "Expand all" })).toBeVisible();

  await page.getByRole("button", { name: "Expand all" }).click();
  await expect(page.getByLabel("Headline")).toBeVisible();
});

// Dedicated login (E2E_REORDER_USER), not the shared beforeEach's
// builder-user session: dnd-kit's keyboard coordinate getter moves the
// virtual drag position by the *dragged element's own rendered height* per
// arrow press, so this test's single ArrowDown only lands on the very next
// section when Employment/Education both have zero entries. E2E_BUILDER_USER
// accumulates real, uncleaned-up entries from every other builder.spec.ts
// test that runs first (documented pattern throughout this file) — this
// used to be worked around by keeping the test early in the file, which
// degraded back into flake as more tests were added ahead of it over time
// (confirmed: failed intermittently once repositioned at #14). A dedicated
// account whose resume is reset to zero entries on every run (global-
// setup.ts) removes the geometry dependency at its root instead of relying
// on file position.
test("section order can be reordered with the keyboard, not just drag", async ({ page }) => {
  // See the employment-entries test's identical comment above — same retry
  // loop, same real timeout bug it fixes.
  test.setTimeout(90_000);

  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_REORDER_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_REORDER_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");
  await expect(page.locator("[data-builder-ready]").first()).toBeAttached();
  // ResumePreview's one-page auto-fit (use-one-page-fit.ts) runs a
  // synchronous measurement pass on mount — startup doesn't wait for
  // that client-side work to settle, and the extra reflows right after
  // hydration were enough to reintroduce timing flake into this test's
  // keyboard interaction. Wait for the real preview's own data-fit-ready
  // instead of a blind delay. (TemplatePicker's own thumbnail instances,
  // also ResumePreview, aren't mounted here — they live under the
  // Customize tab, Epic 8a, not the Edit tab this test stays on.)
  await page.locator('.resume-sheet[data-fit-ready="true"]').last().waitFor();

  // h2.text-xl also matches the "Personal details" and "Links" headings
  // above the sortable list (Template moved to the Customize tab in Epic
  // 8a, so it's no longer one of these), so the sortable sections start at
  // index 2.
  const headings = page.locator("h2.text-xl");
  await expect(headings.nth(2)).toHaveText("Experience");
  await expect(headings.nth(3)).toHaveText("Education");

  const dragHandle = page.getByRole("button", { name: "Drag to reorder" }).first();

  // What this test is actually about is that a keyboard move reorders the
  // list — not which absolute index the section lands on. dnd-kit's
  // sortable moves by the dragged element's own rendered height per arrow
  // press, so on a slower machine a single press can carry Experience two
  // slots instead of one: CI saw index 3 hold "Skills" rather than
  // "Experience" while the old loop's weaker condition (index 2 is
  // "Education") already read as success. Asserting the relationship
  // instead of the index keeps the real behaviour covered without
  // depending on measured geometry.
  async function experienceIsBelowEducation() {
    const order = await headings.allTextContents();
    const education = order.indexOf("Education");
    const experience = order.indexOf("Experience");
    return education !== -1 && experience !== -1 && education < experience;
  }

  // Same as the employment-entries test above: the resulting order is the
  // only success condition, because an undetected-but-successful move
  // otherwise sends the next attempt moving the section further along.
  let moved = false;
  for (let attempt = 1; attempt <= 8 && !moved; attempt++) {
    await performKeyboardMove(page, dragHandle);
    moved = await experienceIsBelowEducation();
  }
  expect(moved).toBe(true);
});

test("a summary over the soft limit shows an advisory counter, not a blocking error", async ({
  page,
}) => {
  const longSummary = "x".repeat(2050);
  await page.getByLabel("Summary").fill(longSummary);
  await page.getByLabel("Full name").click(); // blur to trigger autosave

  // Advisory only — no destructive-styled error text anywhere near the field.
  await expect(page.getByText("2050 / 2000 characters")).toBeVisible();
  await expect(page.locator("p.text-destructive")).toHaveCount(0);

  // And it actually persisted (not silently rejected server-side either).
  await page.waitForTimeout(3_000);
  await page.reload();
  await expect(page.getByLabel("Summary")).toHaveValue(longSummary, { timeout: 10_000 });
});

test("adding a position with 'currently working here' disables the end date", async ({ page }) => {
  await page.getByRole("button", { name: "Add position" }).click();

  // .last() — a concurrently-running test in this shared, unisolated
  // document (fullyParallel) may have already added its own position.
  await page.getByLabel("Company").last().fill("Acme Corp");
  await page.getByLabel("Title").last().fill("Staff Engineer");
  // getByLabel matches Base UI's Checkbox twice (the visible custom
  // checkbox plus a hidden native input kept for form semantics) — getByRole
  // correctly excludes the aria-hidden one.
  await page.getByRole("checkbox", { name: "Currently working here" }).last().check();

  await expect(page.getByLabel("End").last()).toBeDisabled();
  await expect(page.getByText("Staff Engineer · Acme Corp")).toBeVisible();
});

test("adding an education entry updates the live preview", async ({ page }) => {
  await page.getByRole("button", { name: "Add education" }).click();

  // .last() — a concurrently-running test in this shared, unisolated
  // document (fullyParallel) may have already added its own education entry.
  await page.getByLabel("School").last().fill("MIT");
  await page.getByLabel("Degree").last().fill("BSc Computer Science");

  await expect(page.getByText("BSc Computer Science · MIT")).toBeVisible();
});

test("adding education with 'currently studying here' disables the end date", async ({ page }) => {
  await page.getByRole("button", { name: "Add education" }).click();

  // .last() — a concurrently-running test in this shared, unisolated
  // document (fullyParallel) may have already added its own education entry.
  await page.getByLabel("School").last().fill("MIT");
  await page.getByLabel("Degree").last().fill("BSc Computer Science");
  // getByLabel matches Base UI's Checkbox twice (the visible custom
  // checkbox plus a hidden native input kept for form semantics) — getByRole
  // correctly excludes the aria-hidden one.
  await page.getByRole("checkbox", { name: "Currently studying here" }).last().check();

  await expect(page.getByLabel("End").last()).toBeDisabled();
  await expect(page.getByText("BSc Computer Science · MIT")).toBeVisible();
});

test("adding a custom section with an item updates the live preview", async ({ page }) => {
  await page.getByRole("button", { name: "Add custom section" }).click();
  await page.getByPlaceholder("Section title (e.g. Certifications)").fill("Certifications");
  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByPlaceholder("Heading", { exact: true }).fill("AWS Certified");

  // The template renders section headings uppercase via CSS, so match
  // case-insensitively rather than asserting on visual casing. Scoped to
  // .resume-sheet (the actual live preview, what this test is about) —
  // "AWS Certified" also now appears as the entry's own collapsed-row
  // summary heading (Epic 17b), so an unscoped getByText would ambiguously
  // match both.
  const preview = page.locator(".resume-sheet").last();
  await expect(preview.getByText(/certifications/i)).toBeVisible();
  await expect(preview.getByText("AWS Certified")).toBeVisible();
});

test("adding a duplicate skill (case-insensitive) is silently ignored", async ({ page }) => {
  const skillInput = page.getByPlaceholder("e.g. TypeScript");
  await skillInput.fill("TypeScript");
  await skillInput.press("Enter");
  await skillInput.fill("typescript");
  await skillInput.press("Enter");

  // Scoped to the skill row's own "Remove TypeScript" button, not a bare
  // page-wide text search — "TypeScript" legitimately renders twice on
  // the page at once now (the edit row's own name span, redesigned into
  // a standalone element by the resume.io-style skills redesign, plus the
  // live preview's skill list item), so an unscoped exact-text count of 1
  // would be wrong even with the dedup working correctly.
  await expect(page.getByRole("button", { name: "Remove TypeScript" })).toHaveCount(1);
});

// resume.io-style redesign (2026-08-30) — "Show skill level on resume" is
// a single section-wide toggle, not a per-skill decision: turning it off
// hides every level bar in the preview without clearing the levels
// themselves, and turning it back on restores exactly what was there.
test("the show-skill-level toggle hides/shows the level bar without losing the set level", async ({
  page,
}) => {
  // .level-bar only ever renders visible on the Essential template
  // (template-styles.ts's HIDDEN_BY_DEFAULT_CSS hides it for every other
  // template) — same setup the language-level test above uses.
  await page.getByRole("link", { name: "Customize" }).click();
  const templateSaved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await page.getByRole("button", { name: "Essential" }).click();
  await templateSaved;
  await page.getByRole("link", { name: "Edit" }).click();

  const skillName = `Skill-${crypto.randomUUID().slice(0, 8)}`;
  const skillInput = page.getByPlaceholder("e.g. TypeScript");
  await skillInput.fill(skillName);
  await skillInput.press("Enter");

  const levelSelect = page.getByLabel(`${skillName} level`);
  await levelSelect.click();
  await page.getByRole("option", { name: "Expert" }).click();

  const preview = page.locator('.resume-sheet[data-template="essential"]').last();
  await expect(preview.locator('[data-section="skills"] .level-bar[data-level="5"]')).toBeVisible();

  // The toggle's UI effect is synchronous local state — the save itself
  // is fire-and-forget (same "direct per-click save, not the debounced
  // autosave" pattern as accentColor/templateId), so there's no network
  // round-trip to wait on before asserting the immediate UI change.
  await page.getByRole("checkbox", { name: "Show skill level on resume" }).uncheck();

  // The dropdown itself disappears while levels are hidden — nothing to
  // set a level on until it's shown again.
  await expect(levelSelect).toBeHidden();
  // Scoped to the skills section specifically, not the bare
  // .level-bar — a concurrently-running test in this shared,
  // unisolated document (fullyParallel) may have its own visible
  // language-level bar at the same time, which a broader selector
  // would wrongly pick up.
  await expect(preview.locator('[data-section="skills"] .level-bar')).toHaveCount(0);

  await page.getByRole("checkbox", { name: "Show skill level on resume" }).check();
  await expect(page.getByLabel(`${skillName} level`)).toHaveText(/Expert/);
  await expect(preview.locator('[data-section="skills"] .level-bar[data-level="5"]')).toBeVisible();
});

test("an end date before the start date is blocked with an inline error", async ({ page }) => {
  await page.getByRole("button", { name: "Add position" }).click();
  // .last() — a concurrently-running test in this shared, unisolated
  // document (fullyParallel) may have already added its own position.
  await page.getByLabel("Start").last().fill("2022-01");
  await page.getByLabel("End").last().fill("2020-01");
  await page.getByLabel("Company").last().click(); // blur End to trigger validation

  await expect(page.getByText("End date can't be before the start date")).toBeVisible();
});

test("deleting a position shows an undo option that restores it", async ({ page }) => {
  await page.getByRole("button", { name: "Add position" }).click();
  // .last() throughout — a concurrently-running test in this shared,
  // unisolated document (fullyParallel) may have already added its own
  // position, so both the field and the Remove button must target the
  // entry this test just added, not whichever happens to be first.
  await page.getByLabel("Company").last().fill("Acme Corp");
  await page.getByRole("button", { name: "Remove position" }).last().click();

  await expect(page.getByText("Position removed.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();

  await expect(page.getByLabel("Company").last()).toHaveValue("Acme Corp");
});

test("a position deleted past the undo window can still be restored from Recently deleted", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Add position" }).click();
  const company = crypto.randomUUID();
  await page.getByLabel("Company").last().fill(company);
  await page.getByRole("button", { name: "Remove position" }).last().click();

  // Let the 5s client-side undo window actually elapse (don't click Undo) —
  // that's what triggers the durable tombstone (recordDeletedEntryAction)
  // this test exists to prove, not just the in-memory toast.
  await page.waitForTimeout(5_500);

  await page.getByRole("button", { name: "Recently deleted" }).click();
  await page.getByText(company).waitFor();
  await page.getByText(company).locator("..").getByRole("button", { name: "Restore" }).click();

  await expect(page.getByText(company).first()).toBeVisible({ timeout: 10_000 });
  // No cleanup here — same established pattern as every other test in this
  // file (e.g. "adding a position with 'currently working here'" above):
  // this shared seeded user's document has no per-test isolation, and every
  // builder test leaves its own entries behind. The one test that genuinely
  // needed a low-entry-count Employment section (keyboard section-reorder)
  // is deliberately placed early in this file, before any of that
  // accumulation happens, rather than having every other test defend
  // against it individually.
});

test("a link URL without a scheme is auto-prefixed with https:// on save", async ({ page }) => {
  await page.getByRole("button", { name: "Add link" }).click();
  // .last(): this shared seeded user's document can already have link
  // entries from other tests' concurrent autosaves under fullyParallel —
  // the entry this test's own click just appended is always the last one.
  const url = crypto.randomUUID() + ".example.com";
  await page.getByLabel("URL").last().fill(url);
  await page.getByLabel("Full name").click(); // blur to trigger autosave
  // Wait for the real "SAVED" toast rather than a blind timeout — the
  // prefix itself is applied server-side in the schema's transform, not
  // reflected back into this input until the next load, but the toast
  // confirms the write actually landed before reloading to check it.
  await expect(page.getByText("SAVED", { exact: true })).toBeVisible({ timeout: 5_000 });

  await page.reload();
  await expect(page.getByText(`https://${url}`)).toBeVisible({ timeout: 10_000 });
});

test("adding a link with a type and label updates the live preview", async ({ page }) => {
  await page.getByRole("button", { name: "Add link" }).click();
  await page.getByLabel("Link type").last().selectOption("linkedin");
  // The https:// prefix is a server-side transform (see the test above) —
  // not reflected client-side until the next load, so the preview shows the
  // raw value the user just typed.
  const handle = crypto.randomUUID();
  await page.getByLabel("URL").last().fill(`linkedin.com/in/${handle}`);
  await page.getByLabel("Label (optional)").last().fill("LinkedIn");

  await expect(page.getByText(`linkedin.com/in/${handle}`)).toBeVisible();
});

test("content that overflows even at max compression shows a page pager, not a single tall scroll", async ({
  page,
}) => {
  // Explicit, not whatever template a prior test in this shared,
  // unisolated document happened to leave selected — Essential (Epic 14)
  // deliberately never shows this pager (its CSS Grid layout can't
  // combine with multi-column pagination, see template-styles.ts), so
  // this test would flake against it specifically if left implicit.
  await page.getByRole("link", { name: "Customize" }).click();
  await page.getByRole("button", { name: "Minimal" }).click();
  await page.getByRole("link", { name: "Edit" }).click();

  // Deliberately huge — enough to overflow one page regardless of whatever
  // else this shared seeded document already has from other tests, and
  // enough to still overflow even after every compression level
  // (use-one-page-fit.ts) has been tried. Epic 13 replaces the old "your
  // resume is now 2 pages" text banner with a real page-flip pager once
  // this happens — see resume-pager.tsx.
  const hugeSummary = "This sentence exists purely to force page overflow in a test. ".repeat(120);
  await page.getByLabel("Summary").fill(hugeSummary);
  await page.getByLabel("Full name").click(); // blur to trigger autosave

  const nextPageButton = page.getByRole("button", { name: "Next page" });
  await expect(nextPageButton).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();

  // The multi-column layout keeps every page's content in the DOM at
  // once — only scrollLeft changes between pages, not innerText (all
  // pages' text is always "present", just clipped by overflow:hidden) —
  // so scrollLeft is what actually proves the pager moved, not a text
  // diff. Regression guard for a real bug found during manual
  // verification: scrollTo({behavior:"smooth"}) silently never reaches
  // its target on this overflow:hidden element, leaving the "n / N"
  // label and the actual visible page out of sync.
  const preview = page.locator(".resume-sheet[data-paginated]").last();
  const scrollLeftBefore = await preview.evaluate((el) => el.scrollLeft);

  await nextPageButton.click();
  await expect(page.getByText(/^2 \/ \d+$/)).toBeVisible();
  await expect(async () => {
    const scrollLeftAfter = await preview.evaluate((el) => el.scrollLeft);
    expect(scrollLeftAfter).toBeGreaterThan(scrollLeftBefore);
  }).toPass({ timeout: 5_000 });
});

test("Insert example fills the summary with a category-matched example, never auto-applied", async ({
  page,
}) => {
  await page.getByLabel("Headline").fill("Senior Software Engineer");

  // .first(): Employment entries (from other tests in this shared document)
  // also render their own "Insert example" button — the summary one is the
  // first in DOM order (Personal Details renders before the sortable list).
  await page.getByRole("button", { name: "Insert example" }).first().click();

  await expect(page.getByLabel("Summary")).toHaveValue(/software engineer/i);
});

test("Insert example fills an employment description with a category-matched bullet", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Add position" }).click();
  await page.getByLabel("Title").last().fill("Software Engineer");
  // Description is a rich-text editor (Epic 17c: DescriptionEditor/Tiptap),
  // a contenteditable div rather than an <input>/<textarea> — toHaveText
  // (textContent), not toHaveValue, is the right assertion for it.
  await expect(page.getByLabel("Description", { exact: true }).last()).toHaveText("");

  await page.getByRole("button", { name: "Insert example" }).last().click();

  await expect(page.getByLabel("Description", { exact: true }).last()).toHaveText(
    /feature|migration|CI\/CD|pipeline/i,
  );
});

// Epic 17c: description fields are real Tiptap rich text now, not plain
// strings — proves the whole pipeline end to end (editor -> sanitized HTML
// on save -> persists across reload -> renders as real markup, not escaped
// text, in the live preview that also backs PDF export), not just that the
// toolbar button visually toggles.
test("bold formatting in a description field persists and renders as real markup", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Add position" }).click();
  await page.getByLabel("Title").last().fill("Rich Text Test");
  await page.getByLabel("Company").last().fill("RichCo");

  const description = page.getByLabel("Description", { exact: true }).last();
  await expectLiveEditor(description);
  await description.click();
  await page.keyboard.type("bold text");
  await page.keyboard.press("ControlOrMeta+a");
  // .last(): this new entry's DescriptionEditor is the last one mounted on
  // the page, so its own Bold toolbar button is the last "Bold" button too
  // — avoids depending on DescriptionEditor's exact DOM nesting (Tiptap's
  // EditorContent wraps the actual contenteditable element in its own
  // extra div, so a relative "up from the editor" traversal doesn't land
  // where it looks like it should).
  await page.getByRole("button", { name: "Bold", exact: true }).last().click();
  await expect(description.locator("strong")).toHaveText("bold text");

  // Wait for the actual save round-trip, not a blind timeout — same
  // reasoning as the document-rename test above (Epic 15).
  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await page.getByLabel("Company").last().click();
  await saved;

  await page.reload();
  await expect(
    page
      .getByLabel("Description", { exact: true })
      .filter({ hasText: "bold text" })
      .last()
      .locator("strong"),
  ).toHaveText("bold text");

  const preview = page.locator(".resume-sheet").last();
  await expect(preview.locator(".entry-desc strong", { hasText: "bold text" })).toBeVisible();
});

// Direct user feedback: "the dotted list not working, the numbered list not
// working" — toggling a list was already producing real <ul>/<ol><li>
// markup (DOM structure was never the bug), just with zero visible marker:
// Tailwind's preflight sets `list-style: none` globally on every ul/ol, and
// nothing added it back for either the editor or the rendered preview/PDF.
// Asserting on the actual computed CSS property, not just DOM structure,
// is what actually proves this fix — a DOM-structure-only assertion would
// have passed even on the broken version.
test("bullet and numbered lists render real visible markers, and a link is underlined, in the preview", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Add position" }).click();
  await page.getByLabel("Title").last().fill("Bullet List Test");
  await page.getByLabel("Company").last().fill("ListCo");

  const bulletDescription = page.getByLabel("Description", { exact: true }).last();
  await expectLiveEditor(bulletDescription);
  await bulletDescription.click();
  await page.keyboard.type("bullet item");
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Bullet list", exact: true }).last().click();
  await expect(bulletDescription.locator("ul li").filter({ hasText: "bullet item" })).toBeVisible();

  const preview = page.locator(".resume-sheet").last();
  await expect(preview.locator(".entry-desc ul", { hasText: "bullet item" })).toHaveCSS(
    "list-style-type",
    "disc",
  );

  // Link, on the same selection — applying a link already produced a real
  // <a href> (DOM structure fine), but the resume preview/PDF's
  // .entry-desc a rule was `color: inherit` with no underline at all,
  // making the link completely indistinguishable from plain text once
  // rendered (invisible in an exported PDF, not just theoretically). The
  // editor itself already underlines links while editing
  // (description-editor.tsx's own [&_a]:underline class) — this brings the
  // rendered preview/PDF in line with that.
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Link", exact: true }).last().click();
  await page.getByLabel("Link URL").last().fill("https://example.com");
  await page.getByRole("button", { name: "Apply" }).last().click();
  await expect(preview.locator(".entry-desc a", { hasText: "bullet item" })).toHaveCSS(
    "text-decoration-line",
    "underline",
  );

  // Numbered list, in its own separate entry — avoids a real Tiptap quirk
  // unrelated to this fix: toggling bulletList -> orderedList on the same
  // selection can leave a stray empty <li> behind alongside the real one
  // (confirmed by reproducing it directly), which would make a shared-
  // entry assertion here flaky for a reason that has nothing to do with
  // what's actually being tested.
  await page.getByRole("button", { name: "Add position" }).click();
  await page.getByLabel("Title").last().fill("Numbered List Test");
  await page.getByLabel("Company").last().fill("ListCo Two");

  const numberedDescription = page.getByLabel("Description", { exact: true }).last();
  await expectLiveEditor(numberedDescription);
  await numberedDescription.click();
  await page.keyboard.type("numbered item");
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Numbered list", exact: true }).last().click();
  await expect(
    numberedDescription.locator("ol li").filter({ hasText: "numbered item" }),
  ).toBeVisible();
  await expect(preview.locator(".entry-desc ol", { hasText: "numbered item" })).toHaveCSS(
    "list-style-type",
    "decimal",
  );
});

test("selecting a target country suggests visibility defaults, always overridable", async ({
  page,
}) => {
  await page.getByLabel("Target country").click();
  await page.getByRole("option", { name: "Germany" }).click();

  // .first()/.last(): both the date-of-birth and marital-status fields
  // render an identically-labeled "Show on resume" checkbox — DOB's comes
  // first in DOM order. getByRole("checkbox", ...), not getByLabel: Base
  // UI's Checkbox exposes the real (checkable, but visually hidden)
  // <input> only via its accessible role, same pattern already used above
  // for "Currently working here".
  const showDob = page.getByRole("checkbox", { name: "Show on resume" }).first();
  const showMarital = page.getByRole("checkbox", { name: "Show on resume" }).last();
  await expect(showDob).toBeChecked();
  await expect(showMarital).toBeChecked();

  await page.getByLabel("Marital status").fill("Married");
  const sheet = page.locator('.resume-sheet[data-fit-ready="true"]').last();
  await sheet.waitFor();
  await expect(sheet).toContainText("Married");

  await showMarital.uncheck();
  await expect(sheet).not.toContainText("Married");
});

// Placed near the end deliberately: by this point in the shared seeded
// document, many earlier tests have added real Employment/Education/Links
// entries, so the edit column reliably has more content than fits in one
// viewport — exactly the condition this fix needs to prove itself against.
// Real regression coverage for two bugs found only through manual Chrome
// verification, not from CSS spec-reading: a malformed calc() (Tailwind's
// bracket syntax needs underscores where a real space would go) and
// flex-1's flex-basis:0% silently overriding an explicit height on the
// same element (fixed with lg:flex-none) — see builder-shell.tsx's own
// comments for the full story.
test("the builder page itself doesn't scroll — edit and preview columns scroll independently", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  // Wait for a real settle signal, not just navigation — the same
  // data-fit-ready attribute Epic 5's one-page-fit already uses to prove
  // the layout has actually finished a real pass, not just started one.
  await page.locator('.resume-sheet[data-fit-ready="true"]').last().waitFor();

  const { bodyScrollable, leftHasOverflow } = await page.evaluate(() => {
    const main = document.querySelector("main");
    const left = main?.children[0] as HTMLElement;
    return {
      bodyScrollable: document.documentElement.scrollHeight > window.innerHeight + 1,
      leftHasOverflow: left.scrollHeight > left.clientHeight,
    };
  });

  expect(bodyScrollable).toBe(false);
  expect(leftHasOverflow).toBe(true);
});

// These three share E2E_BUILDER_USER, and that caller may hold only one PDF
// export at a time (spec 0006, AC-4): side by side, the second would get
// 409. Serial keeps them one after another.
test.describe("PDF export", () => {
  test.describe.configure({ mode: "serial" });

  // No form-filling here — global-setup.ts already seeds a resume document
  // for this user before the suite runs, which is all export needs (a 404
  // happens only when no resume exists at all). Writing personalDetails here
  // would race the other builder tests' autosave writes on the same shared
  // user's document under fullyParallel.
  test("exporting the resume returns a real PDF", async ({ page }) => {
    const response = await page.request.get("/api/resumes/export");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("application/pdf");

    const body = await response.body();
    expect(body.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  // Regression guard for the "clicking Export PDF feels stuck" bug — the
  // button used to be a bare `<a href download>` with zero client-side
  // visibility into progress, so nothing on screen changed while Puppeteer
  // spent several real seconds generating the PDF server-side. It's now a
  // fetch-as-blob download (download-file.ts) specifically so this button
  // has a promise to show a loading state against.
  test("clicking Export PDF shows a loading state and produces a real download", async ({
    page,
  }) => {
    const exportButton = page.getByRole("button", { name: "Export PDF" });
    const downloadPromise = page.waitForEvent("download");
    await exportButton.click();

    await expect(page.getByRole("button", { name: "Exporting PDF…" })).toBeDisabled();

    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/);
    await expect(exportButton).toBeEnabled({ timeout: 15_000 });
  });

  test("exporting the cover letter returns a real PDF", async ({ page }) => {
    const response = await page.request.get("/api/resumes/export-cover-letter");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("application/pdf");

    const body = await response.body();
    expect(body.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });
});

// Epic 11 — DOCX export, minimal template only. The seeded builder-user
// resume defaults to templateId "minimal" (global-setup.ts), so this
// exercises the real success path without needing a template switch.
// docx files are zip archives — "PK\x03\x04" is the real zip local-file
// magic number, the same signature check the PDF test above does for
// "%PDF-".
test("exporting the resume as DOCX returns a real docx file for the minimal template", async ({
  page,
}) => {
  const response = await page.request.get("/api/resumes/export-docx");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe(
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );

  const body = await response.body();
  expect(body.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
});

// A template that hasn't earned supportsDocxExport (template-metadata.ts)
// should genuinely 404, not silently generate a broken/empty document —
// matches the PRD's own explicit stance this epic is scoped around.
//
// Deliberately its own login (E2E_SHARE_USER), not the shared beforeEach's
// builder-user session: switching templateId away from minimal, even
// briefly, collides under fullyParallel with every other test in this file
// that asserts an exact templateId on that same shared seeded document
// (confirmed for real — this test originally used the builder-user's own
// resume and intermittently broke "picking an accent color and a template
// both persist across reload" running concurrently). E2E_SHARE_USER has
// exactly one resume, and sharing.spec.ts's own test never touches
// templateId, so there's nothing left to race — deliberately not
// E2E_DASHBOARD_USER either, since dashboard.spec.ts actively creates/
// duplicates resumes for that account, which would make the bare
// `/builder` route's "most recently updated" resolution genuinely
// ambiguous under concurrent execution.
test("DOCX export 404s for a template that doesn't support it", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_SHARE_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_SHARE_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/builder");

  await page.getByRole("link", { name: "Customize" }).click();
  const templateSaved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await page.getByRole("button", { name: "Classic" }).click();
  await templateSaved;

  const response = await page.request.get("/api/resumes/export-docx");
  expect(response.status()).toBe(404);
});

// Spec 0012, AC-6: the builder shows saved values in its server HTML and stays
// locked until startup, so a click or keystroke made early is never lost.
test("the builder shows saved values while starting up, locked until data-builder-ready", async ({
  page,
}) => {
  const fullName = page.locator("#fullName");
  const savedName = `Startup Lock ${Date.now()}`;
  const nameSaved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
    { timeout: 10_000 },
  );
  await fullName.fill(savedName);
  await nameSaved;

  // Hold every client chunk until released, so the page sits on its server
  // HTML the way a slow connection would leave it.
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/chunks\/.+\.js/, async (route) => {
    await released;
    await route.continue();
  });
  await page.reload({ waitUntil: "domcontentloaded" });

  await expect(fullName).toHaveValue(savedName);
  await expect(fullName).toBeDisabled();
  await expect(page.getByRole("button", { name: "Add link" })).toBeDisabled();
  await expect(page.locator("[data-builder-ready]")).toHaveCount(0);

  release();
  await expect(page.locator("[data-builder-ready]").first()).toBeAttached();
  await expect(fullName).toBeEnabled();
  await expect(fullName).toHaveValue(savedName);

  const linkRows = page.getByLabel("Link type");
  const before = await linkRows.count();
  await page.getByRole("button", { name: "Add link" }).click();
  await expect(linkRows).toHaveCount(before + 1);
});
