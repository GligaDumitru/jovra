// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  saveLinksAction: vi.fn().mockResolvedValue(undefined),
  recordDeletedEntryAction: vi.fn().mockResolvedValue(undefined),
}));

import { LinksForm } from "@/components/builder/links-form";
import type { LinkEntryInput } from "@/lib/validations/resume";

function makeLink(overrides: Partial<LinkEntryInput> = {}): LinkEntryInput {
  return { id: crypto.randomUUID(), label: "", url: "", type: "other", ...overrides };
}

describe("LinksForm", () => {
  it("renders one card per existing link", () => {
    render(
      <LinksForm
        defaultValues={[makeLink({ url: "https://a.com" }), makeLink({ url: "https://b.com" })]}
        onValuesChange={vi.fn()}
      />,
    );
    expect(screen.getByDisplayValue("https://a.com")).toBeInTheDocument();
    expect(screen.getByDisplayValue("https://b.com")).toBeInTheDocument();
  });

  it("renders nothing but the add button when there are no links", () => {
    render(<LinksForm defaultValues={[]} onValuesChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Add link" })).toBeInTheDocument();
    expect(screen.queryByLabelText("URL")).not.toBeInTheDocument();
  });

  it("renders each saved link into the server HTML (spec 0012, AC-6)", () => {
    const html = renderToString(
      <LinksForm defaultValues={[makeLink({ url: "https://a.com" })]} onValuesChange={vi.fn()} />,
    );
    expect(html).toContain('value="https://a.com"');
  });

  it("adding a link appends a new empty card", async () => {
    render(<LinksForm defaultValues={[]} onValuesChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Add link" }));
    expect(screen.getByLabelText("URL")).toBeInTheDocument();
  });

  it("disables Move up on the first link and Move down on the last", () => {
    render(
      <LinksForm
        defaultValues={[makeLink({ url: "https://a.com" }), makeLink({ url: "https://b.com" })]}
        onValuesChange={vi.fn()}
      />,
    );
    const upButtons = screen.getAllByRole("button", { name: "Move up" });
    const downButtons = screen.getAllByRole("button", { name: "Move down" });
    expect(upButtons[0]).toBeDisabled();
    expect(downButtons[1]).toBeDisabled();
    expect(upButtons[1]).toBeEnabled();
    expect(downButtons[0]).toBeEnabled();
  });

  it("removing a link shows an inline 'removed' state with Undo, not an immediate delete", async () => {
    render(
      <LinksForm defaultValues={[makeLink({ url: "https://a.com" })]} onValuesChange={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove link" }));
    expect(screen.getByText("Link removed.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    expect(screen.queryByDisplayValue("https://a.com")).not.toBeInTheDocument();
  });

  it("undo restores the link's fields", async () => {
    render(
      <LinksForm defaultValues={[makeLink({ url: "https://a.com" })]} onValuesChange={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove link" }));
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByDisplayValue("https://a.com")).toBeInTheDocument();
    expect(screen.queryByText("Link removed.")).not.toBeInTheDocument();
  });

  it("calls onValuesChange as the form's values change", async () => {
    const onValuesChange = vi.fn();
    render(<LinksForm defaultValues={[]} onValuesChange={onValuesChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Add link" }));
    await waitFor(() => {
      expect(onValuesChange).toHaveBeenCalledWith([expect.objectContaining({ url: "" })]);
    });
  });

  it("lists every link type as a select option", () => {
    render(<LinksForm defaultValues={[makeLink()]} onValuesChange={vi.fn()} />);
    expect(screen.getByRole("option", { name: "LinkedIn" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Portfolio" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Website" })).toBeInTheDocument();
  });
});
