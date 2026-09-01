// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getLocale: vi.fn(async () => "ro"),
  getTranslations: vi.fn(async (namespace: string) => (key: string) => `${namespace}.${key}`),
}));
vi.mock("next/navigation", () => ({ useRouter: vi.fn(() => ({ refresh: vi.fn() })) }));
vi.mock("@/app/actions/locale", () => ({ setLocaleAction: vi.fn().mockResolvedValue(undefined) }));

import { LanguageSwitcher } from "@/components/language-switcher";

describe("LanguageSwitcher", () => {
  it("resolves the locale and aria-label, passing them to the menu", async () => {
    render(await LanguageSwitcher());
    expect(screen.getByRole("combobox", { name: "Header.language" })).toHaveTextContent("🇷🇴");
  });
});
