// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(), useRouter: vi.fn() }));
vi.mock("@/app/actions/resume", () => ({ createResumeAction: vi.fn() }));

import { usePathname, useRouter } from "next/navigation";

import { createResumeAction } from "@/app/actions/resume";
import { MobileTabBarNav } from "@/components/mobile-tab-bar-nav";
import { registerLeaveGuard } from "@/lib/leave-guard";

const push = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(useRouter).mockReturnValue({ push } as never);
});

// Rendered directly here: mobile-tab-bar.tsx has already decided this
// belongs on the route by the time it mounts.
describe("MobileTabBarNav", () => {
  it("marks the active route's link", () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
    render(<MobileTabBarNav />);
    expect(screen.getByRole("link", { name: /Resumes/ })).toHaveClass("text-foreground");
    expect(screen.getByRole("link", { name: /Account/ })).toHaveClass("text-muted-foreground");
  });

  it("New resume creates a resume via the same action dashboard-shell.tsx uses, then navigates to it", async () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
    vi.mocked(createResumeAction).mockResolvedValue({ id: "r1" });
    render(<MobileTabBarNav />);
    await userEvent.click(screen.getByRole("button", { name: "Create new resume" }));
    expect(createResumeAction).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith("/builder/r1");
  });

  it("New resume doesn't navigate when the action fails", async () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
    vi.mocked(createResumeAction).mockResolvedValue({ error: "Something went wrong" });
    render(<MobileTabBarNav />);
    await userEvent.click(screen.getByRole("button", { name: "Create new resume" }));
    expect(push).not.toHaveBeenCalled();
  });

  // Spec 0014, AC-8.
  it("New resume waits for the leave guard before it creates anything", async () => {
    vi.mocked(usePathname).mockReturnValue("/dashboard");
    vi.mocked(createResumeAction).mockResolvedValue({ id: "r1" });
    const ask = vi.fn<(proceed: () => void) => void>();
    const unregister = registerLeaveGuard(ask);
    try {
      render(<MobileTabBarNav />);
      await userEvent.click(screen.getByRole("button", { name: "Create new resume" }));
      expect(ask).toHaveBeenCalledOnce();
      expect(createResumeAction).not.toHaveBeenCalled();

      await act(async () => ask.mock.calls[0][0]());
      expect(push).toHaveBeenCalledWith("/builder/r1");
    } finally {
      unregister();
    }
  });
});
