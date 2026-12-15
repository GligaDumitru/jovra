import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));

import { cookies } from "next/headers";

import { setLocaleAction } from "@/app/actions/locale";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("setLocaleAction", () => {
  it("sets the locale cookie for a supported locale", async () => {
    const set = vi.fn();
    vi.mocked(cookies).mockResolvedValue({ set } as never);

    await setLocaleAction("ro");

    expect(set).toHaveBeenCalledWith("locale", "ro", {
      maxAge: 60 * 60 * 24 * 365,
      path: "/",
    });
  });

  it("does nothing for an unsupported locale", async () => {
    const set = vi.fn();
    vi.mocked(cookies).mockResolvedValue({ set } as never);

    await setLocaleAction("de");

    expect(set).not.toHaveBeenCalled();
  });

  it("does nothing for garbage input", async () => {
    const set = vi.fn();
    vi.mocked(cookies).mockResolvedValue({ set } as never);

    await setLocaleAction("<script>alert(1)</script>");

    expect(set).not.toHaveBeenCalled();
  });

  it.each([{ $ne: null }, ["en"], 42, null])(
    "does nothing for non string input %j",
    async (locale) => {
      const set = vi.fn();
      vi.mocked(cookies).mockResolvedValue({ set } as never);

      await setLocaleAction(locale as never);

      expect(set).not.toHaveBeenCalled();
    },
  );
});
