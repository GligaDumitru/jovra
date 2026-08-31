// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ProficiencyLevelSelect } from "@/components/builder/proficiency-level-select";

describe("ProficiencyLevelSelect", () => {
  it("shows 'No level' when the level is null", () => {
    render(<ProficiencyLevelSelect level={null} onChange={vi.fn()} label="Go" />);
    expect(screen.getByText("No level")).toBeInTheDocument();
  });

  it("shows the mapped label for a set level", () => {
    render(<ProficiencyLevelSelect level={4} onChange={vi.fn()} label="Go" />);
    expect(screen.getByText("Experienced")).toBeInTheDocument();
  });

  it("has an accessible label combining the skill/language name", () => {
    render(<ProficiencyLevelSelect level={null} onChange={vi.fn()} label="Go" />);
    expect(screen.getByRole("combobox", { name: "Go level" })).toBeInTheDocument();
  });

  it("selecting a level calls onChange with the numeric value", async () => {
    const onChange = vi.fn();
    render(<ProficiencyLevelSelect level={null} onChange={onChange} label="Go" />);
    await userEvent.click(screen.getByRole("combobox", { name: "Go level" }));
    await userEvent.click(await screen.findByRole("option", { name: "Expert" }));
    expect(onChange).toHaveBeenCalledWith(5);
  });

  it("selecting 'No level' calls onChange with null", async () => {
    const onChange = vi.fn();
    render(<ProficiencyLevelSelect level={3} onChange={onChange} label="Go" />);
    await userEvent.click(screen.getByRole("combobox", { name: "Go level" }));
    await userEvent.click(await screen.findByRole("option", { name: "No level" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
