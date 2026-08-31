// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));

import { usePathname } from "next/navigation";

import { HeaderNavLink } from "@/components/header-nav-link";

describe("HeaderNavLink", () => {
  it("marks itself active on an exact path match", () => {
    vi.mocked(usePathname).mockReturnValue("/builder");
    render(<HeaderNavLink href="/builder">Builder</HeaderNavLink>);
    expect(screen.getByRole("link", { name: "Builder" })).toHaveAttribute("data-active", "");
  });

  it("marks itself active on a nested path", () => {
    vi.mocked(usePathname).mockReturnValue("/builder/abc123");
    render(<HeaderNavLink href="/builder">Builder</HeaderNavLink>);
    expect(screen.getByRole("link", { name: "Builder" })).toHaveAttribute("data-active", "");
  });

  it("is not active on an unrelated path", () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
    render(<HeaderNavLink href="/builder">Builder</HeaderNavLink>);
    expect(screen.getByRole("link", { name: "Builder" })).not.toHaveAttribute("data-active");
  });
});
