// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { LayoutSettingsPanel } from "@/components/builder/layout-settings-panel";
import { defaultLayoutSettings } from "@/lib/validations/resume";

describe("LayoutSettingsPanel", () => {
  it("shows fallback values for every number field when unset", () => {
    render(<LayoutSettingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    expect(screen.getByLabelText("Top & bottom margin")).toHaveValue(0.5);
    expect(screen.getByLabelText("Between sections")).toHaveValue(18);
    expect(screen.getByLabelText("Between titles & content")).toHaveValue(6);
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

  it("editing a margin field calls onChange with the numeric value for just that field", () => {
    const onChange = vi.fn();
    render(<LayoutSettingsPanel value={defaultLayoutSettings} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Top & bottom margin"), { target: { value: "0.75" } });
    expect(onChange).toHaveBeenCalledWith({ ...defaultLayoutSettings, marginTopBottom: 0.75 });
  });

  it("clearing a number field passes null, not NaN", () => {
    const onChange = vi.fn();
    render(
      <LayoutSettingsPanel
        value={{ ...defaultLayoutSettings, sectionGap: 20 }}
        onChange={onChange}
      />,
    );
    fireEvent.change(screen.getByLabelText("Between sections"), { target: { value: "" } });
    expect(onChange).toHaveBeenCalledWith({ ...defaultLayoutSettings, sectionGap: null });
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
