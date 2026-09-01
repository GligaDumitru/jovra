// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/auth", () => ({
  githubSignInAction: vi.fn(),
  loginAction: vi.fn(),
  requestLoginCodeAction: vi.fn(),
  verifyLoginCodeAction: vi.fn(),
}));

import { loginAction, requestLoginCodeAction, verifyLoginCodeAction } from "@/app/actions/auth";
import { LoginWizard, type LoginWizardLabels } from "@/components/auth/login-wizard";

const labels: LoginWizardLabels = {
  emailLabel: "Email",
  next: "Next",
  or: "or",
  continueWithGithub: "Continue with GitHub",
  edit: "Edit",
  sendingCode: "Sending…",
  sendEmailCode: "Send email code",
  usePasswordInstead: "Use password instead",
  passwordLabel: "Password",
  signingIn: "Signing in…",
  signIn: "Sign in",
  back: "Back",
  codeSentMessage: "We emailed a 6-digit code to {email}.",
  codeLabel: "Code",
  verifying: "Verifying…",
  verify: "Verify",
  resendCode: "Resend code",
  resendCodeCooldown: "Resend code ({seconds}s)",
};

async function goToEmailStep() {
  render(<LoginWizard labels={labels} />);
  await userEvent.type(screen.getByLabelText("Email"), "a@b.com");
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
}

describe("LoginWizard — start step", () => {
  it("renders the email field and GitHub button", () => {
    render(<LoginWizard labels={labels} />);
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with GitHub" })).toBeInTheDocument();
  });

  it("rejects an invalid email before advancing", async () => {
    render(<LoginWizard labels={labels} />);
    await userEvent.type(screen.getByLabelText("Email"), "not-an-email");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText(/valid email/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });

  it("advances to the method step with a valid email", async () => {
    await goToEmailStep();
    expect(screen.getByText("a@b.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send email code" })).toBeInTheDocument();
  });
});

describe("LoginWizard — method step", () => {
  it("Edit returns to the start step with the email cleared", async () => {
    await goToEmailStep();
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Email")).toHaveValue("");
  });

  it("sending a code calls the action and advances to the code step", async () => {
    vi.mocked(requestLoginCodeAction).mockResolvedValue(undefined);
    await goToEmailStep();
    await userEvent.click(screen.getByRole("button", { name: "Send email code" }));
    expect(requestLoginCodeAction).toHaveBeenCalledWith({ email: "a@b.com" });
    expect(await screen.findByLabelText("Code")).toBeInTheDocument();
  });

  it("shows an error and stays on the method step if sending the code fails", async () => {
    vi.mocked(requestLoginCodeAction).mockResolvedValue({ error: "Too many requests." });
    await goToEmailStep();
    await userEvent.click(screen.getByRole("button", { name: "Send email code" }));
    expect(await screen.findByText("Too many requests.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Code")).not.toBeInTheDocument();
  });

  it("'Use password instead' advances to the password step", async () => {
    await goToEmailStep();
    await userEvent.click(screen.getByRole("button", { name: "Use password instead" }));
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });
});

describe("LoginWizard — password step", () => {
  async function goToPasswordStep() {
    await goToEmailStep();
    await userEvent.click(screen.getByRole("button", { name: "Use password instead" }));
  }

  it("submits email + typed password to loginAction", async () => {
    vi.mocked(loginAction).mockResolvedValue(undefined);
    await goToPasswordStep();
    await userEvent.type(screen.getByLabelText("Password"), "correct-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(loginAction).toHaveBeenCalledWith({ email: "a@b.com", password: "correct-password" });
  });

  it("shows a server error on invalid credentials", async () => {
    vi.mocked(loginAction).mockResolvedValue({
      error: "Invalid email or password, or account not yet verified.",
    });
    await goToPasswordStep();
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password, or account not yet verified.",
    );
  });

  it("Back returns to the method step", async () => {
    await goToPasswordStep();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: "Send email code" })).toBeInTheDocument();
  });
});

describe("LoginWizard — code step", () => {
  async function goToCodeStep() {
    vi.mocked(requestLoginCodeAction).mockResolvedValue(undefined);
    await goToEmailStep();
    await userEvent.click(screen.getByRole("button", { name: "Send email code" }));
    await screen.findByLabelText("Code");
  }

  it("shows the composed 'we emailed a code to <email>' message", async () => {
    await goToCodeStep();
    expect(screen.getByText("We emailed a 6-digit code to a@b.com.")).toBeInTheDocument();
  });

  it("rejects a malformed code client-side without calling the action", async () => {
    await goToCodeStep();
    await userEvent.type(screen.getByLabelText("Code"), "12a");
    await userEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(await screen.findByText("Enter the 6-digit code")).toBeInTheDocument();
    expect(verifyLoginCodeAction).not.toHaveBeenCalled();
  });

  it("submits a valid 6-digit code", async () => {
    vi.mocked(verifyLoginCodeAction).mockResolvedValue(undefined);
    await goToCodeStep();
    await userEvent.type(screen.getByLabelText("Code"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(verifyLoginCodeAction).toHaveBeenCalledWith({ email: "a@b.com", code: "123456" });
  });

  it("shows a server error for a wrong code", async () => {
    vi.mocked(verifyLoginCodeAction).mockResolvedValue({
      error: "That code is invalid or expired.",
    });
    await goToCodeStep();
    await userEvent.type(screen.getByLabelText("Code"), "000000");
    await userEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That code is invalid or expired.");
  });

  it("Back returns to the method step", async () => {
    await goToCodeStep();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: "Send email code" })).toBeInTheDocument();
  });
});

describe("LoginWizard — GitHub", () => {
  it("submits the GitHub sign-in form action", () => {
    render(<LoginWizard labels={labels} />);
    const form = screen.getByRole("button", { name: "Continue with GitHub" }).closest("form");
    expect(form).toHaveAttribute("action");
  });
});
