// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/header-auth-section", () => ({
  HeaderAuthSection: () => <div>header-auth-section</div>,
}));

import { SiteHeader } from "@/components/site-header";

describe("SiteHeader", () => {
  it("renders the brand link and the auth section slot", async () => {
    render(<SiteHeader />);
    expect(screen.getByRole("link", { name: /Jovra/ })).toHaveAttribute("href", "/");
    expect(await screen.findByText("header-auth-section")).toBeInTheDocument();
  });
});
