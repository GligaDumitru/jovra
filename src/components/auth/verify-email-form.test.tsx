// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/actions/auth", () => ({ verifyEmailAction: vi.fn() }));

import { verifyEmailAction } from "@/app/actions/auth";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";

const labels = {
  confirm: "Confirm my email",
  confirming: "Confirming…",
  failed: "Something went wrong.",
};

const press = () => userEvent.click(screen.getByRole("button", { name: labels.confirm }));

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, "", "/verify-email?token=live-token");
  render(<VerifyEmailForm token="live-token" labels={labels} />);
});

describe("VerifyEmailForm", () => {
  it("takes the token out of the address bar without verifying by itself", () => {
    expect(window.location.pathname + window.location.search).toBe("/verify-email");
    expect(verifyEmailAction).not.toHaveBeenCalled();
  });

  it("verifies on click, then goes to the login page", async () => {
    vi.mocked(verifyEmailAction).mockResolvedValue({ message: "Email verified." });
    await press();
    expect(verifyEmailAction).toHaveBeenCalledExactlyOnceWith({ token: "live-token" });
    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/login?verified=1");
  });

  it("disables the button while confirming", async () => {
    let finish!: () => void;
    vi.mocked(verifyEmailAction).mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(undefined);
      }),
    );
    await press();
    expect(screen.getByRole("button", { name: labels.confirming })).toBeDisabled();
    await act(async () => finish());
  });

  it("shows the server's error and can be retried with the same token", async () => {
    vi.mocked(verifyEmailAction).mockResolvedValueOnce({ error: "Too many requests." });
    await press();
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests.");
    expect(router.replace).not.toHaveBeenCalled();

    await press();
    expect(verifyEmailAction).toHaveBeenLastCalledWith({ token: "live-token" });
    expect(router.replace).toHaveBeenCalledOnce();
  });

  it("shows an error when the action itself throws, instead of a dead button", async () => {
    vi.mocked(verifyEmailAction).mockRejectedValue(new Error("network"));
    await press();
    expect(await screen.findByRole("alert")).toHaveTextContent(labels.failed);
    expect(screen.getByRole("button", { name: labels.confirm })).toBeEnabled();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
