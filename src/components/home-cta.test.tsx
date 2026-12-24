// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/i18n/upload-messages", async () => {
  const { TEST_IMPORT_LABELS, TEST_UPLOAD_LABELS } = await import("@/lib/test/upload-labels");
  return {
    getUploadLabels: vi.fn().mockResolvedValue(TEST_UPLOAD_LABELS),
    getImportLabels: vi.fn().mockResolvedValue(TEST_IMPORT_LABELS),
  };
});
vi.mock("@/lib/i18n/ui-text", async () => {
  const { enUiText } = await import("@/lib/test/translations");
  return { getUiText: vi.fn().mockResolvedValue(enUiText) };
});
// Both signed-in and signed-out CTA components transitively import
// "@/auth" (real next-auth, unimportable outside Next's own bundler, same
// reasoning as every other test file that touches this chain) via the
// import/upload actions — mock those directly instead.
vi.mock("@/app/actions/resume-import", () => ({
  uploadCvAction: vi.fn(),
  importResumeAction: vi.fn(),
}));
vi.mock("@/app/actions/resume", () => ({ createResumeAction: vi.fn() }));
// Both dialogs/redirects call useRouter() — needs the App Router context
// this plain render() doesn't provide.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { HomeCta } from "@/components/home-cta";
import { getSession } from "@/lib/auth/dal";

describe("HomeCta", () => {
  it("shows the same Create my resume / Upload my CV pair for a signed-in user, not an account detour", async () => {
    vi.mocked(getSession).mockResolvedValue({ user: { name: "A" } } as never);
    render(await HomeCta());
    // No account-navigation link — clicking Create goes straight to a new
    // resume via createResumeAction, not a route the user could click here.
    expect(screen.queryByRole("link", { name: /account/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create my resume" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload my CV" })).toBeInTheDocument();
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
