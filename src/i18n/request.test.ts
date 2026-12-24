import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
// next-intl/server resolves to a client-only stub outside a real Next.js
// build (no `react-server` resolve condition in vitest), which throws
// unconditionally — see src/lib/resume/builder-labels.test.ts's own note.
// getRequestConfig is just an identity wrapper around the callback in
// practice, so mock it as one to exercise this file's real cookie/locale
// logic directly.
vi.mock("next-intl/server", () => ({
  getRequestConfig: (fn: unknown) => fn,
}));

import { cookies } from "next/headers";

import requestConfig, { LOCALE_COOKIE } from "@/i18n/request";

function cookieStore(value: string | undefined) {
  return { get: vi.fn(() => (value === undefined ? undefined : { value })) };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("i18n request config", () => {
  it("uses the locale from the cookie when it's a supported locale", async () => {
    vi.mocked(cookies).mockResolvedValue(cookieStore("ro") as never);
    // @ts-expect-error - next-intl's GetRequestConfigParams isn't needed here
    const result = await requestConfig({});
    expect(result.locale).toBe("ro");
    expect(result.messages).toBeTruthy();
  });

  it("falls back to the default locale when the cookie is missing", async () => {
    vi.mocked(cookies).mockResolvedValue(cookieStore(undefined) as never);
    // @ts-expect-error - next-intl's GetRequestConfigParams isn't needed here
    const result = await requestConfig({});
    expect(result.locale).toBe("en");
  });

  it("falls back to the default locale when the cookie value is unsupported", async () => {
    vi.mocked(cookies).mockResolvedValue(cookieStore("xx") as never);
    // @ts-expect-error - next-intl's GetRequestConfigParams isn't needed here
    const result = await requestConfig({});
    expect(result.locale).toBe("en");
  });

  it("uses an explicit supported locale without reading the cookie", async () => {
    // @ts-expect-error - next-intl's GetRequestConfigParams isn't needed here
    const result = await requestConfig({ locale: "fr" });
    expect(result.locale).toBe("fr");
    expect(
      (result.messages as { ResumeDocument: { experience: string } }).ResumeDocument.experience,
    ).toBe("Expérience");
    expect(cookies).not.toHaveBeenCalled();
  });

  it("ignores an unsupported explicit locale and reads the cookie", async () => {
    vi.mocked(cookies).mockResolvedValue(cookieStore("es") as never);
    // @ts-expect-error - next-intl's GetRequestConfigParams isn't needed here
    const result = await requestConfig({ locale: "de" });
    expect(result.locale).toBe("es");
  });

  it("exposes the cookie name used to persist the locale", () => {
    expect(LOCALE_COOKIE).toBe("locale");
  });
});
