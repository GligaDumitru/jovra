// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/auth", () => ({ forgotPasswordAction: vi.fn() }));

import { forgotPasswordAction } from "@/app/actions/auth";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

const labels = { emailLabel: "Email", sending: "Sending…", sendResetLink: "Send reset link" };

describe("ForgotPasswordForm", () => {
  it("shows a validation error for an invalid email", async () => {
    render(<ForgotPasswordForm labels={labels} />);
    await userEvent.type(screen.getByLabelText("Email"), "not-an-email");
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByText("Enter a valid email")).toBeInTheDocument();
    expect(forgotPasswordAction).not.toHaveBeenCalled();
  });

  it("shows the generic confirmation message on success (no account-existence leak)", async () => {
    vi.mocked(forgotPasswordAction).mockResolvedValue({
      message: "If that email is registered, a reset link is on its way.",
    });
    render(<ForgotPasswordForm labels={labels} />);
    await userEvent.type(screen.getByLabelText("Email"), "a@b.com");
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(
      await screen.findByText("If that email is registered, a reset link is on its way."),
    ).toBeInTheDocument();
  });

  it("shows a server error when the action returns one", async () => {
    vi.mocked(forgotPasswordAction).mockResolvedValue({ error: "Enter a valid email." });
    render(<ForgotPasswordForm labels={labels} />);
    await userEvent.type(screen.getByLabelText("Email"), "a@b.com");
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a valid email.");
  });
});
