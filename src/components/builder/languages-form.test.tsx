// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  saveLanguagesAction: vi.fn().mockResolvedValue(undefined),
  saveLanguagesShowLevelAction: vi
    .fn()
    .mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z" }),
  recordDeletedEntryAction: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/components/builder/proficiency-level-select", () => ({
  ProficiencyLevelSelect: ({ label }: { label: string }) => (
    <span data-testid="proficiency-select">{label}</span>
  ),
}));

import { LanguagesForm } from "@/components/builder/languages-form";
import type { LanguageEntryInput } from "@/lib/validations/resume";

function makeLanguage(name: string): LanguageEntryInput {
  return { id: crypto.randomUUID(), name, level: null };
}

describe("LanguagesForm", () => {
  it("renders every existing language by name", () => {
    render(
      <LanguagesForm
        defaultValues={[makeLanguage("Spanish"), makeLanguage("French")]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.getByText("Spanish")).toBeInTheDocument();
    expect(screen.getByText("French")).toBeInTheDocument();
  });

  it("adds a language by pressing Enter", async () => {
    render(
      <LanguagesForm
        defaultValues={[]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("Language"), "German{Enter}");
    expect(screen.getByText("German")).toBeInTheDocument();
  });

  it("silently ignores a case-insensitive duplicate", async () => {
    render(
      <LanguagesForm
        defaultValues={[makeLanguage("Spanish")]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("Language"), "SPANISH{Enter}");
    expect(screen.getAllByText(/spanish/i)).toHaveLength(1);
  });

  it("shows the proficiency select only when showLevel is true", () => {
    const { rerender } = render(
      <LanguagesForm
        defaultValues={[makeLanguage("Spanish")]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("proficiency-select")).not.toBeInTheDocument();
    rerender(
      <LanguagesForm
        defaultValues={[makeLanguage("Spanish")]}
        showLevel={true}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.getByTestId("proficiency-select")).toBeInTheDocument();
  });

  it("removing then undoing a language restores it", async () => {
    render(
      <LanguagesForm
        defaultValues={[makeLanguage("Spanish")]}
        showLevel={false}
        onShowLevelChange={vi.fn()}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove Spanish" }));
    expect(screen.getByText("Removed")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("Spanish")).toBeInTheDocument();
  });

  it("toggling the show-level checkbox calls onShowLevelChange", async () => {
    const onShowLevelChange = vi.fn();
    render(
      <LanguagesForm
        defaultValues={[]}
        showLevel={false}
        onShowLevelChange={onShowLevelChange}
        onValuesChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "Show language level on resume" }));
    await waitFor(() => expect(onShowLevelChange).toHaveBeenCalledWith(true));
  });
});
