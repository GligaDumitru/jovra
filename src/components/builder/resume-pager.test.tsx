// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ResumePager } from "@/components/builder/resume-pager";

describe("ResumePager", () => {
  it("renders nothing for a single page", () => {
    const { container } = render(<ResumePager page={0} totalPages={1} onNavigate={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing for zero pages", () => {
    const { container } = render(<ResumePager page={0} totalPages={0} onNavigate={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the current page and total for multiple pages", () => {
    render(<ResumePager page={1} totalPages={3} onNavigate={vi.fn()} />);
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
  });

  it("disables the previous button on the first page", () => {
    render(<ResumePager page={0} totalPages={3} onNavigate={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
  });

  it("disables the next button on the last page", () => {
    render(<ResumePager page={2} totalPages={3} onNavigate={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();
  });

  it("calls onNavigate with page - 1 when Previous is clicked", async () => {
    const onNavigate = vi.fn();
    render(<ResumePager page={1} totalPages={3} onNavigate={onNavigate} />);
    await userEvent.click(screen.getByRole("button", { name: "Previous page" }));
    expect(onNavigate).toHaveBeenCalledWith(0);
  });

  it("calls onNavigate with page + 1 when Next is clicked", async () => {
    const onNavigate = vi.fn();
    render(<ResumePager page={1} totalPages={3} onNavigate={onNavigate} />);
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onNavigate).toHaveBeenCalledWith(2);
  });
});
