// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const setTheme = vi.hoisted(() => vi.fn());

let pathname = "/";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "system", setTheme }),
}));

vi.mock("@/app/actions/auth", () => ({ logoutAction: vi.fn() }));
vi.mock("@/app/actions/locale", () => ({ setLocaleAction: vi.fn() }));

import { logoutAction } from "@/app/actions/auth";
import { AccountNav } from "@/components/account-nav";
import { registerLeaveGuard } from "@/lib/leave-guard";

const labels = {
  account: "Account",
  accountMenu: "Account menu",
  accountSettings: "Account settings",
  logOut: "Log out",
  language: "Language",
  theme: "Theme",
  themeSystem: "Match system",
  themeLight: "Light",
  themeDark: "Dark",
};

describe("AccountNav", () => {
  it("renders a single 'Account' button linking to /dashboard, only on the marketing homepage", () => {
    pathname = "/";
    render(
      <AccountNav
        name="Ana"
        email="ana@example.com"
        image={null}
        currentLocale="en"
        labels={labels}
      />,
    );
    const link = screen.getByRole("link", { name: "Account" });
    expect(link).toHaveAttribute("href", "/dashboard");
    // No avatar image/initials rendered in this state — that's the
    // full-navbar-only affordance.
    expect(link.querySelector("img")).not.toBeInTheDocument();
  });

  it("shows the avatar trigger on the builder, not the simple Account button", () => {
    pathname = "/builder/abc123";
    render(
      <AccountNav
        name="Ana"
        email="ana@example.com"
        image={null}
        currentLocale="en"
        labels={labels}
      />,
    );
    expect(screen.getByRole("button", { name: "Account menu" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Account" })).not.toBeInTheDocument();
  });

  it("renders the avatar trigger with initials when on /dashboard and there's no photo", () => {
    pathname = "/dashboard";
    render(
      <AccountNav
        name="Ana Rivera"
        email="ana@example.com"
        image={null}
        currentLocale="en"
        labels={labels}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Account menu" });
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveTextContent("AR");
    expect(trigger.querySelector("img")).not.toBeInTheDocument();
  });

  it("renders the avatar trigger with the real photo when one exists", () => {
    pathname = "/dashboard";
    render(
      <AccountNav
        name="Ana"
        email="ana@example.com"
        image="https://example.com/avatar.jpg"
        currentLocale="en"
        labels={labels}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Account menu" });
    const img = trigger.querySelector("img");
    expect(img).toHaveAttribute("src", "https://example.com/avatar.jpg");
  });

  it("falls back to email-derived initials when the user has no name", () => {
    pathname = "/account";
    render(
      <AccountNav
        name={null}
        email="zed@example.com"
        image={null}
        currentLocale="en"
        labels={labels}
      />,
    );
    expect(screen.getByRole("button", { name: "Account menu" })).toHaveTextContent("ZE");
  });

  it("also shows the avatar trigger on /account", () => {
    pathname = "/account";
    render(
      <AccountNav
        name="Ana"
        email="ana@example.com"
        image={null}
        currentLocale="en"
        labels={labels}
      />,
    );
    expect(screen.getByRole("button", { name: "Account menu" })).toBeInTheDocument();
  });

  it("shows the avatar trigger on any other page too, not just the app-shell routes", () => {
    pathname = "/register";
    render(
      <AccountNav
        name="Ana"
        email="ana@example.com"
        image={null}
        currentLocale="en"
        labels={labels}
      />,
    );
    expect(screen.getByRole("button", { name: "Account menu" })).toBeInTheDocument();
  });
});

describe("AccountNav menu", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    pathname = "/dashboard";
    render(
      <AccountNav
        name="Ana Rivera"
        email="ana@example.com"
        image={null}
        currentLocale="en"
        labels={labels}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    await screen.findByRole("menu");
  });

  it("shows who is signed in and links to the account settings", () => {
    expect(screen.getByText("Ana Rivera")).toBeInTheDocument();
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Account settings" })).toHaveAttribute(
      "href",
      "/account",
    );
  });

  it("marks the current theme and switches to the one picked", async () => {
    expect(screen.getByRole("button", { name: "Match system" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(setTheme).toHaveBeenCalledExactlyOnceWith("dark");
  });

  it("logs out from the menu", async () => {
    await userEvent.click(screen.getByRole("menuitem", { name: "Log out" }));
    expect(logoutAction).toHaveBeenCalledOnce();
  });

  // Spec 0014, AC-8.
  it("waits for the leave guard before it logs out", async () => {
    const ask = vi.fn<(proceed: () => void) => void>();
    const unregister = registerLeaveGuard(ask);
    try {
      await userEvent.click(screen.getByRole("menuitem", { name: "Log out" }));
      expect(ask).toHaveBeenCalledOnce();
      expect(logoutAction).not.toHaveBeenCalled();

      ask.mock.calls[0][0]();
      expect(logoutAction).toHaveBeenCalledOnce();
    } finally {
      unregister();
    }
  });
});
