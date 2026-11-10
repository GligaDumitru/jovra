// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async (namespace: string) => (key: string) => `${namespace}.${key}`),
  getLocale: vi.fn(async () => "en"),
}));
vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn() }));
// account-nav-slot.tsx loads this through next/dynamic, so the mocked
// component arrives a tick after render — hence findByText below.
vi.mock("@/components/account-nav", () => ({
  AccountNav: ({ name, email }: { name: string | null; email: string }) => (
    <div>account-nav: {name ?? email}</div>
  ),
}));
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => <button>theme-toggle</button> }));
vi.mock("@/components/language-switcher", () => ({
  LanguageSwitcher: () => <div>language-switcher</div>,
}));

import { HeaderAuthSection } from "@/components/header-auth-section";
import { getSession } from "@/lib/auth/dal";

describe("HeaderAuthSection", () => {
  it("renders AccountNav with the session's name/email when signed in", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: "Ana", email: "ana@example.com" },
    } as never);
    render(await HeaderAuthSection());
    expect(await screen.findByText("account-nav: Ana")).toBeInTheDocument();
  });

  it("falls back to the email when the user has no name", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: null, email: "ana@example.com" },
    } as never);
    render(await HeaderAuthSection());
    expect(await screen.findByText("account-nav: ana@example.com")).toBeInTheDocument();
  });

  it("shows theme/language controls plus a sign-in link and Create my resume CTA when signed out", async () => {
    vi.mocked(getSession).mockResolvedValue(null as never);
    render(await HeaderAuthSection());
    expect(screen.getByRole("button", { name: "theme-toggle" })).toBeInTheDocument();
    expect(screen.getByText("language-switcher")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Header.signIn" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Header.createMyResume" })).toHaveAttribute(
      "href",
      "/builder/new",
    );
  });
});
