// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/auth", () => ({ linkGithubAccountAction: vi.fn() }));

import { linkGithubAccountAction } from "@/app/actions/auth";
import { LinkAccountForm } from "@/components/auth/link-account-form";

const labels = {
  passwordLabel: "Password",
  linking: "Linking…",
  linkAccountAndSignIn: "Link account and sign in",
};

describe("LinkAccountForm", () => {
  it("submits the email from props alongside the typed password", async () => {
    vi.mocked(linkGithubAccountAction).mockResolvedValue(undefined);
    render(<LinkAccountForm email="a@b.com" labels={labels} />);
    await userEvent.type(screen.getByLabelText("Password"), "correct-password");
    await userEvent.click(screen.getByRole("button", { name: "Link account and sign in" }));
    expect(linkGithubAccountAction).toHaveBeenCalledWith({
      email: "a@b.com",
      password: "correct-password",
    });
  });

  it("shows a server error on an incorrect password", async () => {
    vi.mocked(linkGithubAccountAction).mockResolvedValue({ error: "Incorrect password." });
    render(<LinkAccountForm email="a@b.com" labels={labels} />);
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Link account and sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect password.");
  });
});
