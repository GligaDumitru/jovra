// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/header-nav-link", () => ({
  HeaderNavLink: ({ children }: { children: React.ReactNode }) => (
    <span role="link">{children}</span>
  ),
}));
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => <button>theme-toggle</button> }));
vi.mock("@/components/language-switcher", () => ({
  LanguageSwitcher: () => <div>language-switcher</div>,
}));
vi.mock("@/components/header-auth-section", () => ({
  HeaderAuthSection: () => <div>header-auth-section</div>,
}));

import { SiteHeader } from "@/components/site-header";

describe("SiteHeader", () => {
  it("renders the brand link and every header slot", async () => {
    render(<SiteHeader />);
    expect(screen.getByRole("link", { name: /Jovra/ })).toHaveAttribute("href", "/");
    expect(screen.getByRole("button", { name: "theme-toggle" })).toBeInTheDocument();
    expect(await screen.findByText("language-switcher")).toBeInTheDocument();
    expect(await screen.findByText("header-auth-section")).toBeInTheDocument();
  });
});
