// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async (namespace: string) => (key: string) => `${namespace}.${key}`),
}));
vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn() }));
// HomeSignedOutCta -> UploadCvDialog -> uploadCvAction transitively imports
// "@/auth" (real next-auth, unimportable outside Next's own bundler, same
// reasoning as every other test file that touches this chain) — mock the
// action directly so this test never needs to know about that.
vi.mock("@/app/actions/resume-import", () => ({ uploadCvAction: vi.fn() }));
// UploadCvDialog calls useRouter() for its post-submit redirect — needs the
// App Router context this plain render() doesn't provide.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { HomeCta } from "@/components/home-cta";
import { getSession } from "@/lib/auth/dal";

describe("HomeCta", () => {
  it("links to the account page for a signed-in user", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { name: "A" } } as never);
    render(await HomeCta());
    expect(screen.getByRole("link", { name: "Marketing.goToAccount" })).toHaveAttribute(
      "href",
      "/account",
    );
  });

  it("shows Create my resume and Upload my CV for a signed-out visitor", async () => {
    vi.mocked(getSession).mockResolvedValue(null as never);
    render(await HomeCta());
    expect(screen.getByRole("link", { name: "Create my resume" })).toHaveAttribute(
      "href",
      "/builder/new",
    );
    expect(screen.getByRole("button", { name: "Upload my CV" })).toBeInTheDocument();
  });
});
