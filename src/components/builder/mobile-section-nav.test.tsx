// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MobileSectionNav } from "@/components/builder/mobile-section-nav";

const sections = [
  { key: "personal-details", label: "Personal details" },
  { key: "links", label: "Links" },
  { key: "employment", label: "Experience" },
];

// useIsMobile defaults to false without a matchMedia stub — stub it for
// the mobile-specific tests below, matching use-is-mobile.test.ts's own
// stub pattern.
function stubMobile(matches: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches,
    media: "",
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as unknown as typeof window.matchMedia;
}

describe("MobileSectionNav", () => {
  afterEach(() => {
    // @ts-expect-error -- test-only cleanup of a stubbed global
    delete window.matchMedia;
  });

  it("renders nothing at desktop widths — not just CSS-hidden, entirely absent from the DOM", () => {
    // No matchMedia stub — same jsdom-default-false behavior every other
    // consumer of useIsMobile() relies on.
    const { container } = render(<MobileSectionNav sections={sections} onSelect={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a pill for every section on mobile", () => {
    stubMobile(true);
    render(<MobileSectionNav sections={sections} onSelect={vi.fn()} />);
    for (const section of sections) {
      expect(screen.getByRole("button", { name: section.label })).toBeInTheDocument();
    }
  });

  it("calls onSelect with the section's key when its pill is clicked", () => {
    stubMobile(true);
    const onSelect = vi.fn();
    render(<MobileSectionNav sections={sections} onSelect={onSelect} />);
    screen.getByRole("button", { name: "Experience" }).click();
    expect(onSelect).toHaveBeenCalledWith("employment");
    expect(onSelect).toHaveBeenCalledOnce();
  });
});
