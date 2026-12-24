// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/builder/template-picker", () => ({
  TemplatePicker: () => <div>template-picker-content</div>,
}));
vi.mock("@/components/builder/text-settings-panel", () => ({
  TextSettingsPanel: () => <div>text-settings-content</div>,
}));
vi.mock("@/components/builder/margins-and-paddings-panel", () => ({
  MarginsAndPaddingsPanel: () => <div>layout-settings-content</div>,
}));

import { CustomizePanel } from "@/components/builder/customize-panel";
import { defaultLayoutSettings, defaultTextSettings } from "@/lib/validations/resume";

function renderPanel() {
  return render(
    <CustomizePanel
      documentLanguage="en"
      onDocumentLanguageChange={vi.fn()}
      templateId="minimal"
      onTemplateChange={vi.fn()}
      accentColor={null}
      onAccentColorChange={vi.fn()}
      textSettings={defaultTextSettings}
      onTextSettingsChange={vi.fn()}
      layoutSettings={defaultLayoutSettings}
      onLayoutSettingsChange={vi.fn()}
    />,
  );
}

describe("CustomizePanel", () => {
  it("shows the Template & Colors panel by default", () => {
    renderPanel();
    expect(screen.getByText("template-picker-content")).toBeInTheDocument();
    expect(screen.queryByText("text-settings-content")).not.toBeInTheDocument();
  });

  it("switches to the Text panel", async () => {
    renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Text" }));
    expect(screen.getByText("text-settings-content")).toBeInTheDocument();
    expect(screen.queryByText("template-picker-content")).not.toBeInTheDocument();
  });

  it("switches to the Layout panel", async () => {
    renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Layout" }));
    expect(screen.getByText("layout-settings-content")).toBeInTheDocument();
  });

  it("marks the active tab with aria-current", async () => {
    renderPanel();
    expect(screen.getByRole("button", { name: "Template & Colors" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "Text" }));
    expect(screen.getByRole("button", { name: "Text" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Template & Colors" })).toHaveAttribute(
      "aria-current",
      "false",
    );
  });
});
