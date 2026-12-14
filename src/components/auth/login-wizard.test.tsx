// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/auth", () => ({
  githubSignInAction: vi.fn(),
  loginAction: vi.fn(),
  requestLoginLinkAction: vi.fn(),
}));

import { loginAction, requestLoginLinkAction } from "@/app/actions/auth";
import { LoginWizard, type LoginWizardLabels } from "@/components/auth/login-wizard";

const labels: LoginWizardLabels = {
  emailLabel: "Email",
  next: "Next",
  or: "or",
  continueWithGithub: "Continue with GitHub",
  sendingLink: "Sending…",
  passwordLabel: "Password",
  signingIn: "Signing in…",
  signIn: "Sign in",
  back: "Back",
  linkSentTitle: "Check your inbox",
  linkSentMessage: "We just emailed a confirmation link to {email}.",
  usePasswordInstead: "Use password instead",
  forgotPassword: "Forgot your password?",
  noAccount: "No account?",
  registerLink: "Register",
};

async function goToLinkSentStep() {
  vi.mocked(requestLoginLinkAction).mockResolvedValue(undefined);
  render(<LoginWizard labels={labels} />);
  await userEvent.type(screen.getByLabelText("Email"), "a@b.com");
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  await screen.findByText("Check your inbox");
}

describe("LoginWizard — start step", () => {
  it("renders the email field, GitHub button, and register link", () => {
    render(<LoginWizard labels={labels} />);
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with GitHub" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Register" })).toBeInTheDocument();
  });

  it("does not show a forgot-password link on this step", () => {
    render(<LoginWizard labels={labels} />);
    expect(screen.queryByText("Forgot your password?")).not.toBeInTheDocument();
  });

  it("rejects an invalid email without calling the action", async () => {
    render(<LoginWizard labels={labels} />);
    await userEvent.type(screen.getByLabelText("Email"), "not-an-email");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText(/valid email/i)).toBeInTheDocument();
    expect(requestLoginLinkAction).not.toHaveBeenCalled();
  });

  it("sends the link and advances to the link-sent step on a valid email", async () => {
    await goToLinkSentStep();
    expect(requestLoginLinkAction).toHaveBeenCalledWith({ email: "a@b.com" });
    expect(screen.getByText(/We just emailed a confirmation link to a@b.com/)).toBeInTheDocument();
  });

  it("shows an error and stays on the start step if sending the link fails", async () => {
    vi.mocked(requestLoginLinkAction).mockResolvedValue({ error: "Too many requests." });
    render(<LoginWizard labels={labels} />);
    await userEvent.type(screen.getByLabelText("Email"), "a@b.com");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Too many requests.")).toBeInTheDocument();
    expect(screen.queryByText("Check your inbox")).not.toBeInTheDocument();
  });

  // Anyone can use up the mail budget of an address they know, so a refused
  // link must leave password sign-in reachable.
  it("still lets the user sign in with a password when the link is refused", async () => {
    vi.mocked(requestLoginLinkAction).mockResolvedValue({ error: "Too many requests." });
    vi.mocked(loginAction).mockResolvedValue(undefined);
    render(<LoginWizard labels={labels} />);
    expect(screen.queryByRole("button", { name: "Use password instead" })).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Email"), "a@b.com");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(await screen.findByRole("button", { name: "Use password instead" }));
    await userEvent.type(await screen.findByLabelText("Password"), "correct-password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(loginAction).toHaveBeenCalledWith({ email: "a@b.com", password: "correct-password" });
  });
});

describe("LoginWizard — link-sent step", () => {
  it("shows no forgot-password link and no register link on this step", async () => {
    await goToLinkSentStep();
    expect(screen.queryByText("Forgot your password?")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Register" })).not.toBeInTheDocument();
  });

  it("'Use password instead' advances to the password step", async () => {
    await goToLinkSentStep();
    await userEvent.click(screen.getByRole("button", { name: "Use password instead" }));
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });
});

describe("LoginWizard — password step", () => {
  async function goToPasswordStep() {
    await goToLinkSentStep();
    await userEvent.click(screen.getByRole("button", { name: "Use password instead" }));
  }

  it("shows the forgot-password link on this step", async () => {
    await goToPasswordStep();
    expect(screen.getByRole("link", { name: "Forgot your password?" })).toBeInTheDocument();
  });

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

  it("Back returns to the start step", async () => {
    await goToPasswordStep();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });
});

describe("LoginWizard — GitHub", () => {
  it("submits the GitHub sign-in form action", () => {
    render(<LoginWizard labels={labels} />);
    const form = screen.getByRole("button", { name: "Continue with GitHub" }).closest("form");
    expect(form).toHaveAttribute("action");
  });
});
