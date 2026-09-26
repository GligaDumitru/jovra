// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Base UI's Menu popup relies on browser positioning APIs (PointerEvent,
// hasPointerCapture, ResizeObserver) this project's jsdom setup doesn't
// polyfill — same reason no existing test in this codebase opens Select's
// popup either (see select.tsx's own zero interaction-test coverage).
// These tests stick to what's safe to assert without simulating an actual
// open: the trigger itself, and the path-based simple/full branching.
let pathname = "/";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "system", setTheme: vi.fn() }),
}));

vi.mock("@/app/actions/auth", () => ({ logoutAction: vi.fn() }));

import { AccountNav } from "@/components/account-nav";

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
