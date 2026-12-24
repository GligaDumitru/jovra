// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-themes", () => ({ useTheme: vi.fn() }));

import { useTheme } from "next-themes";

import { ThemeToggle } from "@/components/theme-toggle";

describe("ThemeToggle", () => {
  it("toggles from light to dark on click", async () => {
    const setTheme = vi.fn();
    vi.mocked(useTheme).mockReturnValue({ resolvedTheme: "light", setTheme } as never);
    render(<ThemeToggle label="Toggle theme" />);
    await userEvent.click(screen.getByRole("button", { name: "Toggle theme" }));
    expect(setTheme).toHaveBeenCalledWith("dark");
  });

  it("toggles from dark to light on click", async () => {
    const setTheme = vi.fn();
    vi.mocked(useTheme).mockReturnValue({ resolvedTheme: "dark", setTheme } as never);
    render(<ThemeToggle label="Toggle theme" />);
    await userEvent.click(screen.getByRole("button", { name: "Toggle theme" }));
    expect(setTheme).toHaveBeenCalledWith("light");
  });
});
