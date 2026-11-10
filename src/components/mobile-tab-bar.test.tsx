// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(), useRouter: vi.fn() }));
vi.mock("@/app/actions/resume", () => ({ createResumeAction: vi.fn() }));

import { usePathname, useRouter } from "next/navigation";

import { MobileTabBar } from "@/components/mobile-tab-bar";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(useRouter).mockReturnValue({ push: vi.fn() } as never);
});

// The bar's own markup and behaviour live in mobile-tab-bar-nav.test.tsx —
// this file covers only the route gate, which is the part that stays in
// every route's bundle.
describe("MobileTabBar", () => {
  it("renders nothing outside the dashboard/account route group", () => {
    vi.mocked(usePathname).mockReturnValue("/builder");
    const { container } = render(<MobileTabBar />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing on the marketing home page", () => {
    vi.mocked(usePathname).mockReturnValue("/");
    const { container } = render(<MobileTabBar />);
    expect(container).toBeEmptyDOMElement();
  });

  it("loads and renders the bar on /dashboard", async () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
    render(<MobileTabBar />);
    expect(await screen.findByRole("navigation", { name: "Primary" })).toBeInTheDocument();
  });

  it("loads and renders the bar on /account", async () => {
    vi.mocked(usePathname).mockReturnValue("/account");
    render(<MobileTabBar />);
    expect(await screen.findByRole("navigation", { name: "Primary" })).toBeInTheDocument();
  });
});
