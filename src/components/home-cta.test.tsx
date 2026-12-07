// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/dal", () => ({ getSession: vi.fn() }));
// The CTA transitively imports "@/auth" (real next-auth, unimportable
// outside Next's own bundler, same reasoning as every other test file that
// touches this chain) via the import/upload actions — mock those directly.
vi.mock("@/app/actions/resume-import", () => ({
  uploadCvAction: vi.fn(),
  importResumeAction: vi.fn(),
}));
vi.mock("@/app/actions/resume", () => ({ createResumeAction: vi.fn() }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { createResumeAction } from "@/app/actions/resume";
import { HomeCta } from "@/components/home-cta";
import { HomeCtaButtons } from "@/components/marketing/home-cta-buttons";
import { getSession } from "@/lib/auth/dal";

describe("HomeCta", () => {
  it("renders the same two CTAs without waiting on the session", () => {
    // Never resolves: the markup must not depend on the session at all,
    // which is what keeps the real buttons in the prerendered shell
    // instead of a skeleton (see HomeCta's own comment).
    vi.mocked(getSession).mockReturnValue(new Promise(() => {}) as never);
    render(<HomeCta />);
    expect(screen.getByRole("link", { name: "Create my resume" })).toHaveAttribute(
      "href",
      "/builder/new",
    );
    expect(screen.getByRole("button", { name: "Upload my CV" })).toBeInTheDocument();
  });

  it("sends a signed-in visitor straight to a new resume, skipping the wizard", async () => {
    vi.mocked(createResumeAction).mockResolvedValue({ id: "r1" } as never);
    render(<HomeCtaButtons sessionPromise={Promise.resolve({ user: { name: "A" } } as never)} />);
    await userEvent.click(screen.getByRole("link", { name: "Create my resume" }));
    await waitFor(() => expect(createResumeAction).toHaveBeenCalled());
    expect(push).toHaveBeenCalledWith("/builder/r1");
  });

  it("leaves the wizard link alone for a signed-out visitor", async () => {
    vi.mocked(createResumeAction).mockClear();
    render(<HomeCtaButtons sessionPromise={Promise.resolve(null)} />);
    await userEvent.click(screen.getByRole("link", { name: "Create my resume" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/builder/new"));
    expect(createResumeAction).not.toHaveBeenCalled();
  });

  it("navigates natively with no session promise, so the shell works before hydration", async () => {
    vi.mocked(createResumeAction).mockClear();
    push.mockClear();
    render(<HomeCtaButtons />);
    await userEvent.click(screen.getByRole("link", { name: "Create my resume" }));
    expect(push).not.toHaveBeenCalled();
    expect(createResumeAction).not.toHaveBeenCalled();
  });
});
