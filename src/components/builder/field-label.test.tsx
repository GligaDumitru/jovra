// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FieldLabel } from "@/components/builder/field-label";

describe("FieldLabel", () => {
  it("renders its children as label text", () => {
    render(<FieldLabel htmlFor="x">Full name</FieldLabel>);
    expect(screen.getByText("Full name")).toBeInTheDocument();
  });

  it("associates with the given field via htmlFor", () => {
    render(<FieldLabel htmlFor="full-name">Full name</FieldLabel>);
    expect(screen.getByText("Full name")).toHaveAttribute("for", "full-name");
  });

  it("applies the mono label styling class", () => {
    render(<FieldLabel htmlFor="x">Full name</FieldLabel>);
    expect(screen.getByText("Full name")).toHaveClass("t-label");
  });

  it("merges a caller-provided className rather than replacing the default", () => {
    render(
      <FieldLabel htmlFor="x" className="custom-class">
        Full name
      </FieldLabel>,
    );
    const label = screen.getByText("Full name");
    expect(label).toHaveClass("t-label");
    expect(label).toHaveClass("custom-class");
  });
});
