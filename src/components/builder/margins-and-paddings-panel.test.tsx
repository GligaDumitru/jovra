// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { MarginsAndPaddingsPanel } from "@/components/builder/margins-and-paddings-panel";
import { defaultLayoutSettings } from "@/lib/validations/resume";

describe("MarginsAndPaddingsPanel", () => {
  it("shows fallback values for every slider when unset", () => {
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    // jest-dom's toHaveValue checks range inputs against their raw string
    // value, unlike number inputs — hence the string literals here.
    expect(screen.getByLabelText("Top & bottom")).toHaveValue("0.5");
    expect(screen.getByLabelText("Left & right")).toHaveValue("0.5");
    expect(screen.getByLabelText("Between sections")).toHaveValue("18");
    expect(screen.getByLabelText("Between Titles & Content")).toHaveValue("6");
    expect(screen.getByLabelText("Between Content blocks")).toHaveValue("9");
    expect(screen.getByLabelText("Inside the content block")).toHaveValue("3");
  });

  it("formats whole numbers bare and a half-inch fallback with two decimals", () => {
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    expect(screen.getAllByText("0.50 in")).toHaveLength(2);
    expect(screen.getByText("18 pt")).toBeInTheDocument();
  });

  it("hides the reset button when nothing is overridden", () => {
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    expect(
      screen.queryByRole("button", { name: "Reset to template defaults" }),
    ).not.toBeInTheDocument();
  });

  it("shows the reset button once any field is overridden", () => {
    render(
      <MarginsAndPaddingsPanel
        value={{ ...defaultLayoutSettings, marginTopBottom: 1 }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Reset to template defaults" })).toBeInTheDocument();
  });

  it("reset calls onChange with the full default object", async () => {
    const onChange = vi.fn();
    render(
      <MarginsAndPaddingsPanel
        value={{ ...defaultLayoutSettings, marginTopBottom: 1 }}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Reset to template defaults" }));
    expect(onChange).toHaveBeenCalledWith(defaultLayoutSettings);
  });

  it("dragging a slider calls onChange with the numeric value for just that field", () => {
    const onChange = vi.fn();
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Top & bottom"), { target: { value: "0.75" } });
    expect(onChange).toHaveBeenCalledWith({ ...defaultLayoutSettings, marginTopBottom: 0.75 });
  });

  it("every margin/spacing control is a real range input, not a number box", () => {
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    for (const label of [
      "Top & bottom",
      "Left & right",
      "Between sections",
      "Between Titles & Content",
      "Between Content blocks",
      "Inside the content block",
    ]) {
      expect(screen.getByLabelText(label)).toHaveAttribute("type", "range");
    }
  });

  // The slider's wrapping div must grow AND shrink to fill exactly the
  // space its fixed-width siblings (label, pill) leave behind — w-full
  // alone resolves against the whole flex row's width, not "remaining
  // space", so paired with shrink-0 it refused to shrink and pushed the
  // pill (and the row itself) out past the panel's right edge the moment
  // a drag pushed a slider toward its max. flex-1 + min-w-0 is what
  // actually constrains it.
  it("each slider's track is a shrinkable flex-1 item, not a fixed w-full one that can overflow its row", () => {
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    const track = screen.getByLabelText("Between sections").parentElement;
    expect(track).toHaveClass("flex-1");
    expect(track).toHaveClass("min-w-0");
    expect(track).not.toHaveClass("w-full");
    expect(track).not.toHaveClass("shrink-0");
  });

  it("each slider's label is a real <label for> pointing at the input's own id, not just an aria-label", () => {
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    const input = screen.getByLabelText("Between sections");
    expect(input).toHaveAttribute("id");
    const label = document.querySelector(`label[for="${input.id}"]`);
    expect(label).not.toBeNull();
    expect(label).toHaveTextContent("Between sections");
  });

  it("pt sliders span the real 0-36 schema range, not the mockup's own 2-98", () => {
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    const sectionGap = screen.getByLabelText("Between sections");
    expect(sectionGap).toHaveAttribute("min", "0");
    expect(sectionGap).toHaveAttribute("max", "36");
  });

  it("in sliders span the real 0.25-1.5 schema range with a quarter-inch step", () => {
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    const topBottom = screen.getByLabelText("Top & bottom");
    expect(topBottom).toHaveAttribute("min", "0.25");
    expect(topBottom).toHaveAttribute("max", "1.5");
    expect(topBottom).toHaveAttribute("step", "0.25");
  });

  it("selecting US Letter calls onChange with that page format", async () => {
    const onChange = vi.fn();
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={onChange} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Format" }));
    await userEvent.click(await screen.findByRole("option", { name: /Letter/ }));
    expect(onChange).toHaveBeenCalledWith({ ...defaultLayoutSettings, pageFormat: "letter" });
  });

  it("selecting a date format calls onChange with that format", async () => {
    const onChange = vi.fn();
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={onChange} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Date format" }));
    await userEvent.click(await screen.findByRole("option", { name: "03/2022" }));
    expect(onChange).toHaveBeenCalledWith({
      ...defaultLayoutSettings,
      dateFormat: "numeric-slash",
    });
  });

  it("each select shows its placeholder label, not an empty string, when unset", () => {
    render(<MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />);
    expect(screen.getByRole("combobox", { name: "Format" })).toHaveTextContent("A4 (default)");
    expect(screen.getByRole("combobox", { name: "Date format" })).toHaveTextContent(
      "2022-03 (default)",
    );
  });

  it("two panel instances on one page never produce duplicate ids", () => {
    const { container } = render(
      <>
        <MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />
        <MarginsAndPaddingsPanel value={defaultLayoutSettings} onChange={vi.fn()} />
      </>,
    );
    const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
