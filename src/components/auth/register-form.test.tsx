// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/auth", () => ({ registerAction: vi.fn() }));

import { registerAction } from "@/app/actions/auth";
import { RegisterForm } from "@/components/auth/register-form";

const labels = {
  nameLabel: "Name",
  emailLabel: "Email",
  passwordLabel: "Password",
  creatingAccount: "Creating account…",
  createAccount: "Create account",
};

describe("RegisterForm", () => {
  it("renders name/email/password fields", () => {
    render(<RegisterForm labels={labels} />);
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });

  it("shows a client-side validation error for a short password", async () => {
    render(<RegisterForm labels={labels} />);
    await userEvent.type(screen.getByLabelText("Name"), "Ada");
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Password must be at least 8 characters")).toBeInTheDocument();
    expect(registerAction).not.toHaveBeenCalled();
  });

  it("submits valid data to registerAction", async () => {
    vi.mocked(registerAction).mockResolvedValue(undefined);
    render(<RegisterForm labels={labels} />);
    await userEvent.type(screen.getByLabelText("Name"), "Ada");
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "long-enough-pw");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(registerAction).toHaveBeenCalledWith({
      name: "Ada",
      email: "ada@example.com",
      password: "long-enough-pw",
    });
  });

  it("shows the server error returned from the action", async () => {
    vi.mocked(registerAction).mockResolvedValue({
      error: "An account with this email already exists.",
    });
    render(<RegisterForm labels={labels} />);
    await userEvent.type(screen.getByLabelText("Name"), "Ada");
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "long-enough-pw");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "An account with this email already exists.",
    );
  });
});
