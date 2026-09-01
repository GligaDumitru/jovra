// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async (namespace: string) => (key: string) => `${namespace}.${key}`),
}));
vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn() }));

import { HomeCta } from "@/components/home-cta";
import { getSession } from "@/lib/auth/dal";

describe("HomeCta", () => {
  it("links to the account page for a signed-in user", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { name: "A" } } as never);
    render(await HomeCta());
    expect(screen.getByRole("link", { name: "Marketing.goToAccount" })).toHaveAttribute(
      "href",
      "/account",
    );
  });

  it("shows sign-up/sign-in links for a signed-out visitor", async () => {
    vi.mocked(getSession).mockResolvedValue(null as never);
    render(await HomeCta());
    expect(screen.getByRole("link", { name: "Marketing.getStarted" })).toHaveAttribute(
      "href",
      "/register",
    );
    expect(screen.getByRole("link", { name: "Marketing.signIn" })).toHaveAttribute(
      "href",
      "/login",
    );
  });
});
