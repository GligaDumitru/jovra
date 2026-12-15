import { expect, test } from "../fixtures/test";

import { E2E_VISUAL_USER } from "../env";
import { VISUAL_STORAGE_STATE } from "./constants";

test("sign in the visual user", async ({ page, context, baseURL }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_VISUAL_USER.email);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Use password instead" }).click();
  await page.getByLabel("Password").fill(E2E_VISUAL_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");

  await context.addCookies([{ name: "locale", value: "en", url: baseURL! }]);
  await context.storageState({ path: VISUAL_STORAGE_STATE });
});
