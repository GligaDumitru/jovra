import { expect, test } from "./fixtures/test";

import { ResumeModel } from "../src/models/Resume";
import { connectAccounts, createAccount, disconnectAccounts } from "./fixtures/accounts";

// Spec 0009, AC-6: the dashboard list (listUserResumes) is served by
// user_active_updated for both its filter and its sort, so MongoDB never
// sorts in memory. global-setup.ts builds the index (syncIndexes).

test.beforeAll(connectAccounts);
test.afterAll(disconnectAccounts);

type PlanStage = {
  stage?: string;
  indexName?: string;
  inputStage?: PlanStage;
  inputStages?: PlanStage[];
};

function stages(plan: PlanStage): PlanStage[] {
  const children = [plan.inputStage, ...(plan.inputStages ?? [])].filter(
    (child): child is PlanStage => Boolean(child),
  );
  return [plan, ...children.flatMap(stages)];
}

test("the dashboard query scans user_active_updated and sorts nothing in memory", async () => {
  const account = await createAccount("dashboard-index");
  await ResumeModel.create([
    { userId: account.id, name: "One" },
    { userId: account.id, name: "Two" },
    { userId: account.id, name: "Archived", archivedAt: new Date() },
  ]);

  // The same query listUserResumes runs.
  const explained = (await ResumeModel.find({ userId: account.id, archivedAt: null })
    .select("-coverLetter -shareId -sharingEnabled -shareExpiresAt -anonId -archivedAt")
    .sort({ updatedAt: -1 })
    .explain("queryPlanner")) as unknown as { queryPlanner: { winningPlan: PlanStage } };

  // MongoDB 8 may wrap the classic plan in a queryPlan field.
  const winning = explained.queryPlanner.winningPlan as PlanStage & { queryPlan?: PlanStage };
  const all = stages(winning.queryPlan ?? winning);

  expect(all.find((stage) => stage.stage === "IXSCAN")?.indexName).toBe("user_active_updated");
  expect(all.some((stage) => stage.stage === "SORT")).toBe(false);
});
