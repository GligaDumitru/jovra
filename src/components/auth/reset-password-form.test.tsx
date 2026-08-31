// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/auth", () => ({ resetPasswordAction: vi.fn() }));

import { resetPasswordAction } from "@/app/actions/auth";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

const labels = {
  newPasswordLabel: "New password",
  resetting: "Resetting…",
  resetPassword: "Reset password",
};

describe("ResetPasswordForm", () => {
  it("shows a validation error for a short password", async () => {
    render(<ResetPasswordForm token="tok" labels={labels} />);
    await userEvent.type(screen.getByLabelText("New password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByText("Password must be at least 8 characters")).toBeInTheDocument();
    expect(resetPasswordAction).not.toHaveBeenCalled();
  });

  it("submits the token from props alongside the typed password", async () => {
    vi.mocked(resetPasswordAction).mockResolvedValue(undefined);
    render(<ResetPasswordForm token="the-token" labels={labels} />);
    await userEvent.type(screen.getByLabelText("New password"), "long-enough-pw");
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(resetPasswordAction).toHaveBeenCalledWith({
      token: "the-token",
      password: "long-enough-pw",
    });
  });

  it("shows the server error on failure", async () => {
    vi.mocked(resetPasswordAction).mockResolvedValue({ error: "Invalid or expired reset link." });
    render(<ResetPasswordForm token="tok" labels={labels} />);
    await userEvent.type(screen.getByLabelText("New password"), "long-enough-pw");
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid or expired reset link.");
  });
});
