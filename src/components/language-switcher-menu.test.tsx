// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: vi.fn() }));
vi.mock("@/app/actions/locale", () => ({ setLocaleAction: vi.fn().mockResolvedValue(undefined) }));

import { useRouter } from "next/navigation";

import { setLocaleAction } from "@/app/actions/locale";
import { LanguageSwitcherMenu } from "@/components/language-switcher-menu";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(setLocaleAction).mockResolvedValue(undefined);
});

describe("LanguageSwitcherMenu", () => {
  it("shows the current locale's flag on the trigger", () => {
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn() } as never);
    render(<LanguageSwitcherMenu currentLocale="ro" ariaLabel="Language" />);
    expect(screen.getByRole("combobox", { name: "Language" })).toHaveTextContent("🇷🇴");
  });

  it("lists every supported locale as an option", async () => {
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn() } as never);
    render(<LanguageSwitcherMenu currentLocale="en" ariaLabel="Language" />);
    await userEvent.click(screen.getByRole("combobox", { name: "Language" }));
    expect(await screen.findByRole("option", { name: /Română/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Français/ })).toBeInTheDocument();
  });

  it("selecting a new locale sets the cookie and refreshes the router", async () => {
    const refresh = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ refresh } as never);
    render(<LanguageSwitcherMenu currentLocale="en" ariaLabel="Language" />);
    await userEvent.click(screen.getByRole("combobox", { name: "Language" }));
    await userEvent.click(await screen.findByRole("option", { name: /Română/ }));

    expect(setLocaleAction).toHaveBeenCalledWith("ro");
    expect(refresh).toHaveBeenCalled();
  });

  it("selecting the already-active locale does nothing", async () => {
    const refresh = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ refresh } as never);
    render(<LanguageSwitcherMenu currentLocale="en" ariaLabel="Language" />);
    await userEvent.click(screen.getByRole("combobox", { name: "Language" }));
    await userEvent.click(await screen.findByRole("option", { name: /English/ }));

    expect(setLocaleAction).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
