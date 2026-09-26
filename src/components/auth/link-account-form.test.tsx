// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/auth", () => ({
  linkGithubAccountAction: vi.fn(),
  requestLoginLinkAction: vi.fn(),
}));

import { linkGithubAccountAction, requestLoginLinkAction } from "@/app/actions/auth";
import { LinkAccountForm } from "@/components/auth/link-account-form";

const labels = {
  passwordLabel: "Password",
  linking: "Linking…",
  linkAccountAndSignIn: "Link account and sign in",
  sendConfirmationLink: "Send confirmation link",
  sending: "Sending…",
  confirmationSent: "Check your inbox — click the link to link your GitHub account and sign in.",
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("LinkAccountForm — password account", () => {
  it("submits the email from props alongside the typed password", async () => {
    vi.mocked(linkGithubAccountAction).mockResolvedValue(undefined);
    render(<LinkAccountForm email="a@b.com" hasPassword labels={labels} />);
    await userEvent.type(screen.getByLabelText("Password"), "correct-password");
    await userEvent.click(screen.getByRole("button", { name: "Link account and sign in" }));
    expect(linkGithubAccountAction).toHaveBeenCalledWith({
      email: "a@b.com",
      password: "correct-password",
    });
  });

  it("shows a server error on an incorrect password", async () => {
    vi.mocked(linkGithubAccountAction).mockResolvedValue({ error: "Incorrect password." });
    render(<LinkAccountForm email="a@b.com" hasPassword labels={labels} />);
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Link account and sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect password.");
  });
});

describe("LinkAccountForm — passwordless account", () => {
  it("has no password field, only a send-confirmation-link button", () => {
    render(<LinkAccountForm email="a@b.com" hasPassword={false} labels={labels} />);
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send confirmation link" })).toBeInTheDocument();
  });

  it("requests a login link for the account's own email and shows the confirmation", async () => {
    vi.mocked(requestLoginLinkAction).mockResolvedValue({ message: "Check your email." });
    render(<LinkAccountForm email="a@b.com" hasPassword={false} labels={labels} />);
    await userEvent.click(screen.getByRole("button", { name: "Send confirmation link" }));
    expect(requestLoginLinkAction).toHaveBeenCalledWith({ email: "a@b.com" });
    expect(await screen.findByText(labels.confirmationSent)).toBeInTheDocument();
  });
});
