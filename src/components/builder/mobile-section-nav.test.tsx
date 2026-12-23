// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { MobileSectionNav } from "@/components/builder/mobile-section-nav";

const sections = [
  { key: "personal-details", label: "Personal details" },
  { key: "links", label: "Links" },
  { key: "employment", label: "Experience" },
];

describe("MobileSectionNav", () => {
  it("renders at every width and hides itself at lg with CSS, so the server HTML already holds it", () => {
    render(<MobileSectionNav label="Jump to section" sections={sections} onSelect={vi.fn()} />);
    const nav = screen.getByRole("navigation", { name: "Jump to section" });
    expect(nav).toHaveClass("lg:hidden");
  });

  it("takes its accessible name from the label prop", () => {
    render(<MobileSectionNav label="Salt la secțiune" sections={sections} onSelect={vi.fn()} />);
    expect(screen.getByRole("navigation", { name: "Salt la secțiune" })).toBeInTheDocument();
  });

  it("renders a pill for every section", () => {
    render(<MobileSectionNav label="Jump to section" sections={sections} onSelect={vi.fn()} />);
    for (const section of sections) {
      expect(screen.getByRole("button", { name: section.label })).toBeInTheDocument();
    }
  });

  it("calls onSelect with the section's key when its pill is clicked", () => {
    const onSelect = vi.fn();
    render(<MobileSectionNav label="Jump to section" sections={sections} onSelect={onSelect} />);
    screen.getByRole("button", { name: "Experience" }).click();
    expect(onSelect).toHaveBeenCalledWith("employment");
    expect(onSelect).toHaveBeenCalledOnce();
  });
});
