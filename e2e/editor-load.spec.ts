import { expect, test } from "./fixtures/test";

const NOTE = "Couldn't load the editor. Reload the page to edit this description.";

// Spec 0010, AC-5: when the description editor's chunk can't be fetched,
// the field keeps its read only stand in and, after the one retry, a note
// asking for a reload. The rest of the builder keeps editing and saving.
// Only the editor's chunk fails (the one that carries ProseMirror), so the
// page itself loads and hydrates as usual.
test("a description whose editor can't load keeps its stand in and the form still saves", async ({
  page,
}) => {
  let editorChunkRequests = 0;
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    const response = await route.fetch();
    if (/prosemirror/i.test(await response.text())) {
      editorChunkRequests += 1;
      await route.fulfill({ status: 503, body: "" });
      return;
    }
    await route.fulfill({ response });
  });

  await page.goto("/builder");
  await page.getByRole("button", { name: "Add position" }).click();

  const description = page.getByLabel("Description", { exact: true }).last();
  await expect(page.getByText(NOTE)).toBeVisible({ timeout: 5_000 });
  await expect(description).toHaveAttribute("aria-readonly", "true");
  await expect(description).not.toHaveAttribute("contenteditable");
  // The editor spans several chunks; the retry itself is unit tested.
  expect(editorChunkRequests).toBeGreaterThan(0);

  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.status() === 200,
  );
  await page.getByLabel("Full name").fill("Still Saving");
  await saved;
  await page.reload();
  await expect(page.getByLabel("Full name")).toHaveValue("Still Saving");
  // Chunk fetches still in flight would otherwise fail the test as it ends.
  await page.unrouteAll({ behavior: "ignoreErrors" });
});
