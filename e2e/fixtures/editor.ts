import { expect, type Locator, type Page } from "@playwright/test";

// The description editor loads as its own chunk (spec 0010, AC-3). Until it
// arrives each description is a read only stand in with the same label, so
// a test that types into one waits for the live editor first.
export async function expectLiveEditor(description: Locator) {
  await expect(description).toHaveAttribute("contenteditable", "true");
}

// Every description on the page is live: no read only stand in is left.
export async function expectLiveEditors(page: Page) {
  await expect(page.locator('[role="textbox"][aria-readonly="true"]')).toHaveCount(0);
}
