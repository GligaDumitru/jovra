// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ErrorPage from "@/app/error";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Error", () => {
  it("logs the error and shows a retry/home fallback", async () => {
    const error = Object.assign(new Error("boom"), { digest: "abc" });
    const reset = vi.fn();
    render(<ErrorPage error={error} reset={reset} />);

    expect(console.error).toHaveBeenCalledWith(error);
    expect(screen.getByRole("button", { name: "Back home" })).toHaveAttribute("href", "/");

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalled();
  });
});
