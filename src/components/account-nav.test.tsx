// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

// This file used to carry a note saying Base UI's Menu popup could not be
// opened here because jsdom lacks the positioning APIs it needs. That turned
// out to be wrong: clicking the trigger opens the popup fine. The only thing
// missing was useRouter on the next/navigation mock, which next/link needs
// once DropdownMenuLinkItem actually renders.
//
// Leaving the popup untested was expensive — it hid a crash where
// DropdownMenuLabel was used without the DropdownMenuGroup that Base UI's
// Menu.GroupLabel requires, which only throws on open. Hence the
// "when the menu is open" block below: assert what the popup renders, not
// just the trigger.
//
// usePathname is no longer mocked because AccountNav no longer reads it: it
// used to render a plain "Account" link on the marketing homepage and the
// avatar dropdown everywhere else. That branch is gone — every page gets the
// dropdown — so the tests that only proved "the trigger also shows up on
// /account, /register, /builder/..." proved nothing and were dropped with it.
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "system", setTheme: vi.fn() }),
}));

vi.mock("@/app/actions/auth", () => ({ logoutAction: vi.fn() }));

import { AccountNav } from "@/components/account-nav";

const labels = {
  accountMenu: "Account menu",
  accountSettings: "Account settings",
  logOut: "Log out",
  language: "Language",
  theme: "Theme",
  themeSystem: "Match system",
  themeLight: "Light",
  themeDark: "Dark",
};

function renderNav(overrides: Partial<React.ComponentProps<typeof AccountNav>> = {}) {
  return render(
    <AccountNav
      name="Ana Rivera"
      email="ana@example.com"
      image={null}
      currentLocale="en"
      labels={labels}
      {...overrides}
    />,
  );
}

describe("AccountNav", () => {
  it("renders the avatar trigger with initials when there's no photo", () => {
    renderNav();
    const trigger = screen.getByRole("button", { name: "Account menu" });
    expect(trigger).toHaveTextContent("AR");
    expect(trigger.querySelector("img")).not.toBeInTheDocument();
  });

  it("falls back to email-derived initials when the user has no name", () => {
    renderNav({ name: null, email: "zed@example.com" });
    expect(screen.getByRole("button", { name: "Account menu" })).toHaveTextContent("ZE");
  });

  // Base UI's Avatar.Image mounts no <img> until the photo actually loads:
  // useImageLoadingStatus builds `new window.Image()` and only flips to
  // 'loaded' on its onload, so in jsdom — where nothing ever loads — the
  // fallback renders instead. Stubbing window.Image to fire onload on the
  // next tick is what lets this assert the real loaded state rather than
  // the fallback.
  it("renders the avatar trigger with the real photo when one exists", async () => {
    vi.stubGlobal(
      "Image",
      class {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        referrerPolicy = "";
        crossOrigin: string | null = null;
        complete = false;
        naturalWidth = 0;
        set src(_value: string) {
          setTimeout(() => this.onload?.(), 0);
        }
      },
    );

    renderNav({ name: "Ana", image: "https://example.com/avatar.jpg" });

    const trigger = screen.getByRole("button", { name: "Account menu" });
    await waitFor(() => {
      expect(trigger.querySelector("img")).toHaveAttribute("src", "https://example.com/avatar.jpg");
    });

    vi.unstubAllGlobals();
  });

  describe("when the menu is open", () => {
    async function openMenu() {
      renderNav();
      await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    }

    // Regression guard: DropdownMenuLabel throws "MenuGroupContext is
    // missing" unless a DropdownMenuGroup wraps it, and that only happens on
    // open. Rendering the identity block at all is the assertion.
    it("renders the account identity block", async () => {
      await openMenu();
      expect(await screen.findByText("Ana Rivera")).toBeInTheDocument();
      expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    });

    it("renders the three theme segments with the current theme pressed", async () => {
      await openMenu();
      const systemSegment = await screen.findByRole("button", { name: "Match system" });
      expect(systemSegment).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Light" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "false");
    });

    it("renders the account settings link and the log out item", async () => {
      await openMenu();
      expect(await screen.findByRole("menuitem", { name: "Account settings" })).toHaveAttribute(
        "href",
        "/account",
      );
      expect(screen.getByRole("menuitem", { name: "Log out" })).toBeInTheDocument();
    });

    it("labels the theme and language rows", async () => {
      await openMenu();
      expect(await screen.findByText("Theme")).toBeInTheDocument();
      expect(screen.getByText("Language")).toBeInTheDocument();
    });
  });
});
