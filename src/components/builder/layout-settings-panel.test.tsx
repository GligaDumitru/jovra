// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { LayoutSettingsPanel } from "@/components/builder/layout-settings-panel";
import { defaultLayoutSettings } from "@/lib/validations/resume";

describe("LayoutSettingsPanel", () => {
  it("shows fallback values for every slider when unset", () => {
    render(<LayoutSettingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    // jest-dom's toHaveValue checks range inputs against their raw string
    // value, unlike number inputs — hence the string literals here.
    expect(screen.getByLabelText("Top & bottom margin")).toHaveValue("0.5");
    expect(screen.getByLabelText("Between sections")).toHaveValue("18");
    expect(screen.getByLabelText("Between titles & content")).toHaveValue("6");
  });

  it("hides the reset button when nothing is overridden", () => {
    render(<LayoutSettingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    expect(
      screen.queryByRole("button", { name: "Reset to template defaults" }),
    ).not.toBeInTheDocument();
  });

  it("shows the reset button once any field is overridden", () => {
    render(
      <LayoutSettingsPanel
        value={{ ...defaultLayoutSettings, marginTopBottom: 1 }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Reset to template defaults" })).toBeInTheDocument();
  });

  it("reset calls onChange with the full default object", async () => {
    const onChange = vi.fn();
    render(
      <LayoutSettingsPanel
        value={{ ...defaultLayoutSettings, marginTopBottom: 1 }}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Reset to template defaults" }));
    expect(onChange).toHaveBeenCalledWith(defaultLayoutSettings);
  });

  it("dragging a margin slider calls onChange with the numeric value for just that field", () => {
    const onChange = vi.fn();
    render(<LayoutSettingsPanel value={defaultLayoutSettings} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Top & bottom margin"), { target: { value: "0.75" } });
    expect(onChange).toHaveBeenCalledWith({ ...defaultLayoutSettings, marginTopBottom: 0.75 });
  });

  it("every margin/spacing control is a range slider, not a number box", () => {
    render(<LayoutSettingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    for (const label of [
      "Top & bottom margin",
      "Left & right margin",
      "Between sections",
      "Between titles & content",
      "Between content blocks",
      "Inside the content block",
    ]) {
      expect(screen.getByLabelText(label)).toHaveAttribute("type", "range");
    }
  });

  it("shows the live value next to each slider's label, matching the reference panel", () => {
    render(<LayoutSettingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    // Top & bottom and Left & right margin both default to 0.5in.
    expect(screen.getAllByText("0.50 in")).toHaveLength(2);
    expect(screen.getByText("18 pt")).toBeInTheDocument();
  });

  it("selecting US Letter calls onChange with that page format", async () => {
    const onChange = vi.fn();
    render(<LayoutSettingsPanel value={defaultLayoutSettings} onChange={onChange} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Format" }));
    await userEvent.click(await screen.findByRole("option", { name: "US Letter" }));
    expect(onChange).toHaveBeenCalledWith({ ...defaultLayoutSettings, pageFormat: "letter" });
  });

  it("selecting a date format calls onChange with that format", async () => {
    const onChange = vi.fn();
    render(<LayoutSettingsPanel value={defaultLayoutSettings} onChange={onChange} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Date format" }));
    await userEvent.click(await screen.findByRole("option", { name: "03/2022" }));
    expect(onChange).toHaveBeenCalledWith({
      ...defaultLayoutSettings,
      dateFormat: "numeric-slash",
    });
  });
});
