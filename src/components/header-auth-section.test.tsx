// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async (namespace: string) => (key: string) => `${namespace}.${key}`),
}));
vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn() }));
vi.mock("@/app/actions/auth", () => ({ logoutAction: vi.fn() }));

import { HeaderAuthSection } from "@/components/header-auth-section";
import { getSession } from "@/lib/auth/dal";

describe("HeaderAuthSection", () => {
  it("shows the user's name and a logout button when signed in", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: "Ana", email: "ana@example.com" },
    } as never);
    render(await HeaderAuthSection());
    expect(screen.getByRole("link", { name: "Ana" })).toHaveAttribute("href", "/account");
    expect(screen.getByRole("button", { name: "Header.logOut" })).toBeInTheDocument();
  });

  it("falls back to the email when the user has no name", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { name: null, email: "ana@example.com" },
    } as never);
    render(await HeaderAuthSection());
    expect(screen.getByRole("link", { name: "ana@example.com" })).toBeInTheDocument();
  });

  it("shows a sign-in link and a Create my resume CTA when signed out", async () => {
    vi.mocked(getSession).mockResolvedValue(null as never);
    render(await HeaderAuthSection());
    expect(screen.getByRole("link", { name: "Header.signIn" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Header.createMyResume" })).toHaveAttribute(
      "href",
      "/builder/new",
    );
  });
});
