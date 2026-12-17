// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AiErrorMessage, toAiError } from "@/components/builder/ai-error";

describe("toAiError", () => {
  it("returns null when the action succeeded", () => {
    expect(toAiError({ data: "ok" })).toBeNull();
  });

  // covers: AC-1
  it("marks a signed out refusal so the message becomes a sign in link", () => {
    expect(toAiError({ error: "Sign in to use AI tools.", signIn: true })).toEqual({
      message: "Sign in to use AI tools.",
      signIn: true,
    });
  });

  it("treats any other error as plain text", () => {
    expect(toAiError({ error: "Something went wrong." })).toEqual({
      message: "Something went wrong.",
      signIn: false,
    });
  });
});

describe("AiErrorMessage", () => {
  // covers: AC-1. No callback parameter: the anon draft is claimed on sign in.
  it("renders a sign in refusal as a link to /login", () => {
    render(<AiErrorMessage error={{ message: "Sign in to use AI tools.", signIn: true }} />);

    expect(screen.getByRole("link", { name: "Sign in to use AI tools." })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("renders any other error as text with no link", () => {
    render(<AiErrorMessage error={{ message: "Something went wrong.", signIn: false }} />);

    expect(screen.getByText("Something went wrong.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("passes extra props such as role through to the message", () => {
    render(
      <AiErrorMessage role="alert" error={{ message: "Too many requests.", signIn: false }} />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Too many requests.");
  });
});
