// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(), useRouter: vi.fn() }));
vi.mock("@/app/actions/resume", () => ({ createResumeAction: vi.fn() }));

import { usePathname, useRouter } from "next/navigation";

import { createResumeAction } from "@/app/actions/resume";
import { MobileTabBar } from "@/components/mobile-tab-bar";

const push = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(useRouter).mockReturnValue({ push } as never);
});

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

  it("renders on /dashboard", () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
    render(<MobileTabBar />);
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
  });

  it("renders on /account", () => {
    vi.mocked(usePathname).mockReturnValue("/account");
    render(<MobileTabBar />);
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
  });

  it("marks the active route's link", () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
    render(<MobileTabBar />);
    expect(screen.getByRole("link", { name: /Resumes/ })).toHaveClass("text-foreground");
    expect(screen.getByRole("link", { name: /Account/ })).toHaveClass("text-muted-foreground");
  });

  it("New resume creates a resume via the same action dashboard-shell.tsx uses, then navigates to it", async () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
    vi.mocked(createResumeAction).mockResolvedValue({ id: "r1" });
    render(<MobileTabBar />);
    await userEvent.click(screen.getByRole("button", { name: "Create new resume" }));
    expect(createResumeAction).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith("/builder/r1");
  });

  it("New resume doesn't navigate when the action fails", async () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
    vi.mocked(createResumeAction).mockResolvedValue({ error: "Something went wrong" });
    render(<MobileTabBar />);
    await userEvent.click(screen.getByRole("button", { name: "Create new resume" }));
    expect(push).not.toHaveBeenCalled();
  });
});
