// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({
  saveAccentColorAction: vi.fn().mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z" }),
  saveTemplateAction: vi.fn().mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z" }),
}));
vi.mock("@/components/builder/resume-preview", () => ({
  ResumePreview: ({ templateId }: { templateId: string }) => <div>preview-{templateId}</div>,
}));

import { saveAccentColorAction, saveTemplateAction } from "@/app/actions/resume";
import { TemplatePicker } from "@/components/builder/template-picker";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(saveAccentColorAction).mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z" });
  vi.mocked(saveTemplateAction).mockResolvedValue({ updatedAt: "2024-01-01T00:00:00.000Z" });
});

function renderPicker(overrides: Partial<React.ComponentProps<typeof TemplatePicker>> = {}) {
  return render(
    <TemplatePicker
      value="minimal"
      onValueChange={vi.fn()}
      accentColor={null}
      onAccentColorChange={vi.fn()}
      {...overrides}
    />,
  );
}

describe("TemplatePicker", () => {
  it("renders a thumbnail for every template", () => {
    renderPicker();
    expect(screen.getByText("preview-minimal")).toBeInTheDocument();
    expect(screen.getByText("preview-professional")).toBeInTheDocument();
  });

  it("hides each decorative thumbnail from assistive tech (ResumePreview's own h1/h3 structure would otherwise break page heading order)", () => {
    renderPicker();
    const wrapper = screen.getByText("preview-minimal").closest('[aria-hidden="true"]');
    expect(wrapper).not.toBeNull();
  });

  it("filters the gallery by ATS-friendly", async () => {
    renderPicker();
    await userEvent.click(screen.getByRole("button", { name: "ATS" }));
    expect(screen.getByText("preview-minimal")).toBeInTheDocument();
    expect(screen.queryByText("preview-essential")).not.toBeInTheDocument();
  });

  it("filters the gallery by two-column", async () => {
    renderPicker();
    await userEvent.click(screen.getByRole("button", { name: "Two column" }));
    expect(screen.getByText("preview-essential")).toBeInTheDocument();
    expect(screen.queryByText("preview-minimal")).not.toBeInTheDocument();
  });

  it("filters the gallery by DOCX support", async () => {
    renderPicker();
    await userEvent.click(screen.getByRole("button", { name: "DOCX" }));
    expect(screen.getByText("preview-minimal")).toBeInTheDocument();
    expect(screen.queryByText("preview-modern")).not.toBeInTheDocument();
  });

  it("selecting a template calls onValueChange and saves it", async () => {
    const onValueChange = vi.fn();
    renderPicker({ onValueChange });
    await userEvent.click(screen.getByText("preview-modern"));
    expect(onValueChange).toHaveBeenCalledWith("modern");
    expect(saveTemplateAction).toHaveBeenCalledWith("modern", undefined);
  });

  it("clicking a preset accent color swatch calls onAccentColorChange and saves it", async () => {
    const onAccentColorChange = vi.fn();
    renderPicker({ onAccentColorChange });
    await userEvent.click(screen.getByRole("button", { name: "Accent color #2563eb" }));
    expect(onAccentColorChange).toHaveBeenCalledWith("#2563eb");
    expect(saveAccentColorAction).toHaveBeenCalledWith("#2563eb", undefined);
  });

  it("marks the currently selected accent color as pressed", () => {
    renderPicker({ accentColor: "#2563eb" });
    expect(screen.getByRole("button", { name: "Accent color #2563eb" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows a Reset button only when an accent color is set", () => {
    const { rerender } = renderPicker({ accentColor: null });
    expect(screen.queryByRole("button", { name: "Reset" })).not.toBeInTheDocument();
    rerender(
      <TemplatePicker
        value="minimal"
        onValueChange={vi.fn()}
        accentColor="#2563eb"
        onAccentColorChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Reset" })).toBeInTheDocument();
  });

  it("Reset clears the accent color to null", async () => {
    const onAccentColorChange = vi.fn();
    renderPicker({ accentColor: "#2563eb", onAccentColorChange });
    await userEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(onAccentColorChange).toHaveBeenCalledWith(null);
  });

  it("shows an ATS badge only for ATS-friendly templates", () => {
    renderPicker();
    const minimalCard = screen.getByText("preview-minimal").closest("button");
    const essentialCard = screen.getByText("preview-essential").closest("button");
    expect(minimalCard).toHaveTextContent("ATS");
    expect(essentialCard).not.toHaveTextContent("ATS");
  });

  it("shows 2 columns below md, 3 from tablet width up (not a fixed 3-up)", () => {
    const { container } = renderPicker();
    const grid = container.querySelector(".grid")!;
    expect(grid).toHaveClass("grid-cols-2");
    expect(grid).toHaveClass("md:grid-cols-3");
  });
});
