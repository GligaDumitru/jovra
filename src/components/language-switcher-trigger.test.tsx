// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: vi.fn(() => ({ refresh: vi.fn() })) }));
vi.mock("@/app/actions/locale", () => ({ setLocaleAction: vi.fn().mockResolvedValue(undefined) }));

import { LanguageSwitcherTrigger } from "@/components/language-switcher-trigger";

describe("LanguageSwitcherTrigger", () => {
  it("shows the current locale's flag before the real control is loaded", () => {
    render(<LanguageSwitcherTrigger currentLocale="ro" ariaLabel="Language" />);
    expect(screen.getByRole("button", { name: "Language" })).toHaveTextContent("🇷🇴");
  });

  it("swaps in the Select, already open, on the first click", async () => {
    render(<LanguageSwitcherTrigger currentLocale="en" ariaLabel="Language" />);
    await userEvent.click(screen.getByRole("button", { name: "Language" }));

    // The placeholder is gone and the real control took its place — opened
    // by that same click, so nobody has to click twice.
    // Loaded on demand, which can take over the default second on a busy machine.
    expect(
      await screen.findByRole("combobox", { name: "Language" }, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("option", { name: /Română/ })).toBeInTheDocument();
  });
});
