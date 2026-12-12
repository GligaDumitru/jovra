// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/actions/auth", () => ({ completeLoginLinkAction: vi.fn() }));

import { completeLoginLinkAction } from "@/app/actions/auth";
import { LoginLinkForm } from "@/components/auth/login-link-form";

const labels = {
  confirm: "Sign in to Jovra",
  signingIn: "Signing in…",
  invalidToken: "That link is invalid or has expired.",
};

function renderForm() {
  render(<LoginLinkForm token="live-token" labels={labels} />);
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/login-link?token=live-token");
});

describe("LoginLinkForm", () => {
  it("takes the token out of the address bar without signing in by itself", () => {
    renderForm();
    expect(window.location.pathname).toBe("/login-link");
    expect(window.location.search).toBe("");
    expect(completeLoginLinkAction).not.toHaveBeenCalled();
  });

  it("signs in with the token on click, then goes home with a fresh session", async () => {
    vi.mocked(completeLoginLinkAction).mockResolvedValue(undefined);
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Sign in to Jovra" }));
    expect(completeLoginLinkAction).toHaveBeenCalledExactlyOnceWith("live-token");
    expect(router.replace).toHaveBeenCalledWith("/");
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("disables the button while signing in, so a single use token isn't sent twice", async () => {
    let finish!: () => void;
    vi.mocked(completeLoginLinkAction).mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(undefined);
      }),
    );
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Sign in to Jovra" }));
    expect(screen.getByRole("button", { name: "Signing in…" })).toBeDisabled();
    await act(async () => finish());
    expect(screen.getByRole("button", { name: "Sign in to Jovra" })).toBeEnabled();
  });

  it("shows the server's error and stays on the page", async () => {
    vi.mocked(completeLoginLinkAction).mockResolvedValue({ error: "Too many requests." });
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Sign in to Jovra" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests.");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("shows an error when the action itself throws, instead of a dead button", async () => {
    vi.mocked(completeLoginLinkAction).mockRejectedValue(new Error("network"));
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Sign in to Jovra" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(labels.invalidToken);
    expect(screen.getByRole("button", { name: "Sign in to Jovra" })).toBeEnabled();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
