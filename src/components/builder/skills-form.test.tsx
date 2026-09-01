// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  saveSkillsAction: vi.fn().mockResolvedValue(undefined),
  saveSkillsShowLevelAction: vi.fn().mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z" }),
  recordDeletedEntryAction: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/components/builder/proficiency-level-select", () => ({
  ProficiencyLevelSelect: ({ label }: { label: string }) => (
    <span data-testid="proficiency-select">{label}</span>
  ),
}));

import { SkillsForm } from "@/components/builder/skills-form";
import type { SkillEntryInput } from "@/lib/validations/resume";

function makeSkill(name: string): SkillEntryInput {
  return { id: crypto.randomUUID(), name, level: null };
}

describe("SkillsForm", () => {
  it("renders every existing skill by name", () => {
    render(
      <SkillsForm
        defaultValues={[makeSkill("TypeScript"), makeSkill("Go")]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.getByText("TypeScript")).toBeInTheDocument();
    expect(screen.getByText("Go")).toBeInTheDocument();
  });

  it("adds a skill typed into the input via the Add button", async () => {
    render(
      <SkillsForm
        defaultValues={[]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("Skill"), "Rust");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByText("Rust")).toBeInTheDocument();
  });

  it("adds a skill by pressing Enter", async () => {
    render(
      <SkillsForm
        defaultValues={[]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("Skill"), "Rust{Enter}");
    expect(screen.getByText("Rust")).toBeInTheDocument();
  });

  it("clears the draft input after adding", async () => {
    render(
      <SkillsForm
        defaultValues={[]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    const input = screen.getByLabelText("Skill");
    await userEvent.type(input, "Rust{Enter}");
    expect(input).toHaveValue("");
  });

  it("does not add a blank/whitespace-only skill", async () => {
    const onValuesChange = vi.fn();
    render(
      <SkillsForm
        defaultValues={[]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={onValuesChange}
      />,
    );
    await userEvent.type(screen.getByLabelText("Skill"), "   {Enter}");
    expect(onValuesChange).not.toHaveBeenCalledWith([expect.anything()]);
  });

  it("silently ignores a case-insensitive duplicate instead of adding a second row", async () => {
    render(
      <SkillsForm
        defaultValues={[makeSkill("Python")]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("Skill"), "python{Enter}");
    expect(screen.getAllByText(/python/i)).toHaveLength(1);
  });

  it("shows the proficiency select only when showLevel is true", () => {
    const { rerender } = render(
      <SkillsForm
        defaultValues={[makeSkill("Go")]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("proficiency-select")).not.toBeInTheDocument();

    rerender(
      <SkillsForm
        defaultValues={[makeSkill("Go")]}
        showLevel={true}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.getByTestId("proficiency-select")).toBeInTheDocument();
  });

  it("removing a skill shows a 'Removed' state with undo", async () => {
    render(
      <SkillsForm
        defaultValues={[makeSkill("Go")]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove Go" }));
    expect(screen.getByText("Removed")).toBeInTheDocument();
    expect(screen.queryByText("Go")).not.toBeInTheDocument();
  });

  it("undo restores the removed skill", async () => {
    render(
      <SkillsForm
        defaultValues={[makeSkill("Go")]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove Go" }));
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("Go")).toBeInTheDocument();
  });

  it("toggling the show-level checkbox calls onShowLevelChange", async () => {
    const onShowLevelChange = vi.fn();
    render(
      <SkillsForm
        defaultValues={[]}
        showLevel={false}
        onShowLevelChange={onShowLevelChange}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "Show skill level on resume" }));
    await waitFor(() => expect(onShowLevelChange).toHaveBeenCalledWith(true));
  });
});
