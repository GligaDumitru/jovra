// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "--font-resume-inter" }),
  Lora: () => ({ variable: "--font-resume-lora" }),
  Lato: () => ({ variable: "--font-resume-lato" }),
}));

import { TextSettingsPanel } from "@/components/builder/text-settings-panel";
import { defaultTextSettings } from "@/lib/validations/resume";

describe("TextSettingsPanel", () => {
  it("shows 'Template default' when no font override is set", () => {
    render(
      <TextSettingsPanel
        documentLanguage="en"
        onDocumentLanguageChange={vi.fn()}
        value={defaultTextSettings}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText("Template default")).toBeInTheDocument();
  });

  it("shows the template's default line height (140%) when unset", () => {
    render(
      <TextSettingsPanel
        documentLanguage="en"
        onDocumentLanguageChange={vi.fn()}
        value={defaultTextSettings}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText("140%")).toBeInTheDocument();
  });

  it("highlights M as selected by default (the template's own built-in size)", () => {
    render(
      <TextSettingsPanel
        documentLanguage="en"
        onDocumentLanguageChange={vi.fn()}
        value={defaultTextSettings}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "M" })).toHaveClass("bg-secondary");
  });

  it("selecting a font size calls onChange with that step", async () => {
    const onChange = vi.fn();
    render(
      <TextSettingsPanel
        documentLanguage="en"
        onDocumentLanguageChange={vi.fn()}
        value={defaultTextSettings}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "L" }));
    expect(onChange).toHaveBeenCalledWith({ ...defaultTextSettings, fontSize: "l" });
  });

  it("hides the 'Reset to template defaults' button when nothing is overridden", () => {
    render(
      <TextSettingsPanel
        documentLanguage="en"
        onDocumentLanguageChange={vi.fn()}
        value={defaultTextSettings}
        onChange={vi.fn()}
      />,
    );
    expect(
      screen.queryByRole("button", { name: "Reset to template defaults" }),
    ).not.toBeInTheDocument();
  });

  it("shows the reset button once any field is overridden", () => {
    render(
      <TextSettingsPanel
        documentLanguage="en"
        onDocumentLanguageChange={vi.fn()}
        value={{ ...defaultTextSettings, fontSize: "l" }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Reset to template defaults" })).toBeInTheDocument();
  });

  it("reset calls onChange with the full default object", async () => {
    const onChange = vi.fn();
    render(
      <TextSettingsPanel
        documentLanguage="en"
        onDocumentLanguageChange={vi.fn()}
        value={{ ...defaultTextSettings, fontSize: "l" }}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Reset to template defaults" }));
    expect(onChange).toHaveBeenCalledWith(defaultTextSettings);
  });

  it("moving the line-height slider calls onChange with a numeric value", async () => {
    const onChange = vi.fn();
    render(
      <TextSettingsPanel
        documentLanguage="en"
        onDocumentLanguageChange={vi.fn()}
        value={defaultTextSettings}
        onChange={onChange}
      />,
    );
    const slider = screen.getByLabelText("Line height") as HTMLInputElement;
    // fireEvent, not userEvent.type — a range input isn't editable via
    // keystrokes the same way a text field is.
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.change(slider, { target: { value: "120" } });
    expect(onChange).toHaveBeenCalledWith({ ...defaultTextSettings, lineHeight: 120 });
  });

  it("selecting a font from the dropdown calls onChange with that font id", async () => {
    const onChange = vi.fn();
    render(
      <TextSettingsPanel
        documentLanguage="en"
        onDocumentLanguageChange={vi.fn()}
        value={defaultTextSettings}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Primary font" }));
    await userEvent.click(await screen.findByRole("option", { name: "Inter" }));
    expect(onChange).toHaveBeenCalledWith({ ...defaultTextSettings, fontFamily: "inter" });
  });

  // covers: spec 0013 AC-6
  it("shows the resume language, each named in itself, and reports a change", async () => {
    const onDocumentLanguageChange = vi.fn();
    render(
      <TextSettingsPanel
        documentLanguage="fr"
        onDocumentLanguageChange={onDocumentLanguageChange}
        value={defaultTextSettings}
        onChange={vi.fn()}
      />,
    );
    const select = screen.getByRole("combobox", { name: "Resume language" });
    expect(select).toHaveTextContent("Français");
    await userEvent.click(select);
    for (const name of ["English", "Español", "Français", "Română"]) {
      expect(await screen.findByRole("option", { name })).toBeInTheDocument();
    }
    await userEvent.click(screen.getByRole("option", { name: "Română" }));
    expect(onDocumentLanguageChange).toHaveBeenCalledWith("ro");
  });

  it("keeps the resume language when the text settings are reset", async () => {
    const onDocumentLanguageChange = vi.fn();
    render(
      <TextSettingsPanel
        documentLanguage="fr"
        onDocumentLanguageChange={onDocumentLanguageChange}
        value={{ ...defaultTextSettings, fontSize: "l" }}
        onChange={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Reset to template defaults" }));
    expect(onDocumentLanguageChange).not.toHaveBeenCalled();
  });
});
