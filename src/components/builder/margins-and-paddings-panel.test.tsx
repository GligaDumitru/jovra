// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  MarginsAndPaddingsPanel,
  defaultMarginsAndPaddingsSettings,
} from "@/components/builder/margins-and-paddings-panel";

describe("MarginsAndPaddingsPanel", () => {
  it("shows the mockup's default values for every slider", () => {
    render(
      <MarginsAndPaddingsPanel value={defaultMarginsAndPaddingsSettings} onChange={vi.fn()} />,
    );
    expect(screen.getByLabelText("Header & Footer")).toHaveValue("0.5");
    expect(screen.getByLabelText("Top & bottom")).toHaveValue("1");
    expect(screen.getByLabelText("Left & right")).toHaveValue("1");
    expect(screen.getByLabelText("Between sections")).toHaveValue("24");
    expect(screen.getByLabelText("Between Titles & Content")).toHaveValue("24");
    expect(screen.getByLabelText("Between Content blocks")).toHaveValue("12");
    expect(screen.getByLabelText("Inside the content block")).toHaveValue("2");
  });

  it("formats whole numbers bare and the mockup's one non-integer default with two decimals", () => {
    render(
      <MarginsAndPaddingsPanel value={defaultMarginsAndPaddingsSettings} onChange={vi.fn()} />,
    );
    expect(screen.getByText("0.50 in")).toBeInTheDocument();
    // Top & bottom and Left & right both default to 1 in.
    expect(screen.getAllByText("1 in")).toHaveLength(2);
    expect(screen.getAllByText("24 pt")).toHaveLength(2);
    expect(screen.getByText("12 pt")).toBeInTheDocument();
    expect(screen.getByText("2 pt")).toBeInTheDocument();
  });

  it("every margin/spacing control is a real range input, not a number box", () => {
    render(
      <MarginsAndPaddingsPanel value={defaultMarginsAndPaddingsSettings} onChange={vi.fn()} />,
    );
    for (const label of [
      "Header & Footer",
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

  it("dragging a slider calls onChange with the numeric value for just that field", () => {
    const onChange = vi.fn();
    render(
      <MarginsAndPaddingsPanel value={defaultMarginsAndPaddingsSettings} onChange={onChange} />,
    );
    fireEvent.change(screen.getByLabelText("Between sections"), { target: { value: "40" } });
    expect(onChange).toHaveBeenCalledWith({
      ...defaultMarginsAndPaddingsSettings,
      sectionGapPt: 40,
    });
  });

  it("pt sliders span 2-98, reproducing the mockup's own knob positions (24 -> 22.9%, 12 -> 10.4%)", () => {
    render(
      <MarginsAndPaddingsPanel value={defaultMarginsAndPaddingsSettings} onChange={vi.fn()} />,
    );
    const sectionGap = screen.getByLabelText("Between sections");
    expect(sectionGap).toHaveAttribute("min", "2");
    expect(sectionGap).toHaveAttribute("max", "98");
  });

  it("selecting Letter calls onChange with that page format", async () => {
    const onChange = vi.fn();
    render(
      <MarginsAndPaddingsPanel value={defaultMarginsAndPaddingsSettings} onChange={onChange} />,
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Format" }));
    await userEvent.click(await screen.findByRole("option", { name: /Letter/ }));
    expect(onChange).toHaveBeenCalledWith({
      ...defaultMarginsAndPaddingsSettings,
      format: "letter",
    });
  });

  it("selecting a date format calls onChange with that format", async () => {
    const onChange = vi.fn();
    render(
      <MarginsAndPaddingsPanel value={defaultMarginsAndPaddingsSettings} onChange={onChange} />,
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Date format" }));
    await userEvent.click(await screen.findByRole("option", { name: "YYYY-MM-DD" }));
    expect(onChange).toHaveBeenCalledWith({
      ...defaultMarginsAndPaddingsSettings,
      dateFormat: "iso",
    });
  });

  it("each select shows its option's label text, not the raw stored value", () => {
    render(
      <MarginsAndPaddingsPanel value={defaultMarginsAndPaddingsSettings} onChange={vi.fn()} />,
    );
    expect(screen.getByRole("combobox", { name: "Format" })).toHaveTextContent(
      "A4 (8.27” x 11.69”)",
    );
    expect(screen.getByRole("combobox", { name: "Date format" })).toHaveTextContent("DD/MM/YYYY");
  });

  it("two panel instances on one page never produce duplicate ids", () => {
    const { container } = render(
      <>
        <MarginsAndPaddingsPanel value={defaultMarginsAndPaddingsSettings} onChange={vi.fn()} />
        <MarginsAndPaddingsPanel value={defaultMarginsAndPaddingsSettings} onChange={vi.fn()} />
      </>,
    );
    const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
