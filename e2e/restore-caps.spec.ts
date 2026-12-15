import { randomUUID } from "node:crypto";

import { SECTION_CAPS } from "../src/lib/validations/resume";
import { DeletedResumeEntryModel } from "../src/models/DeletedResumeEntry";
import { ResumeModel } from "../src/models/Resume";
import { E2E_BASE_URL } from "./env";
import { connectAccounts, disconnectAccounts } from "./fixtures/accounts";
import { expect, test } from "./fixtures/test";

// A restore from "Recently deleted" obeys the same section caps as a save
// (spec 0003, AC-10): into a full section it is refused and the entry stays
// listed; once there is room, the same entry restores. Runs on a signed out
// draft seeded straight into the database, so no sign in and no shared
// account: the draft and its cookie belong to this test alone.

test.beforeAll(connectAccounts);
test.afterAll(disconnectAccounts);

function job(id: string, company: string) {
  return {
    id,
    company,
    title: "Engineer",
    location: "",
    startDate: "2020-01",
    endDate: "",
    current: true,
    description: "",
  };
}

test("a restore into a full section is refused and kept, then restores once there is room", async ({
  page,
}) => {
  const anonId = `e2e-restore-caps-${randomUUID()}`;
  const company = `Overflow ${randomUUID()}`;
  const cap = SECTION_CAPS.employment;

  const resume = await ResumeModel.create({
    anonId,
    name: "Restore caps",
    templateId: "minimal",
    employment: Array.from({ length: cap }, (_, i) => job(`full-${i}`, `Filler ${i}`)),
  });
  const tombstone = await DeletedResumeEntryModel.create({
    anonId,
    resumeId: resume._id,
    section: "employment",
    data: job("restore-overflow", company),
  });

  try {
    await page
      .context()
      .addCookies([{ name: "jovra_anon_draft", value: anonId, url: E2E_BASE_URL }]);

    const restoreFromPanel = async () => {
      await page.goto("/builder");
      await page.getByRole("button", { name: "Recently deleted" }).click();
      const row = page.getByText(company).locator("..");
      await expect(row).toBeVisible();
      // The panel reloads the page once the restore action returns.
      await Promise.all([
        page.waitForEvent("load"),
        row.getByRole("button", { name: "Restore" }).click(),
      ]);
    };

    // Full: refused, nothing added, the entry is still there to restore.
    await restoreFromPanel();
    expect((await ResumeModel.findById(resume._id).lean())?.employment).toHaveLength(cap);
    expect(await DeletedResumeEntryModel.exists({ _id: tombstone._id })).not.toBeNull();

    // One slot free: the same entry restores and leaves the list.
    await ResumeModel.updateOne({ _id: resume._id }, { $pop: { employment: 1 } });
    await restoreFromPanel();
    const after = await ResumeModel.findById(resume._id).lean();
    expect(after?.employment).toHaveLength(cap);
    expect(after?.employment.some((entry: { company: string }) => entry.company === company)).toBe(
      true,
    );
    expect(await DeletedResumeEntryModel.exists({ _id: tombstone._id })).toBeNull();
  } finally {
    await DeletedResumeEntryModel.deleteMany({ anonId });
    await ResumeModel.deleteOne({ _id: resume._id });
  }
});
