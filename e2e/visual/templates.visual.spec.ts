import { expect, test } from "../fixtures/test";

import { TEMPLATE_IDS } from "../../src/lib/validations/resume";
import { VISUAL_RESUME_IDS } from "../env";
import { VISUAL_RESUME_CONTENT } from "../fixtures/visual-resume";
import { expectScreenshot, openForScreenshot } from "./helpers";

// The page the PDF export prints. One picture per template, so a style
// change that leaks from one template into another shows up as well.
for (const templateId of TEMPLATE_IDS) {
  test(`print page, ${templateId} template`, async ({ page }) => {
    await openForScreenshot(page, `/print/resume?resumeId=${VISUAL_RESUME_IDS[templateId]}`);
    await expect(page.getByText(VISUAL_RESUME_CONTENT.employment[0].company).first()).toBeVisible();
    await expectScreenshot(page, `template-${templateId}`, { fullPage: true });
  });
}
