// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import GlobalError from "@/app/global-error";

describe("GlobalError", () => {
  it("shows a fallback message and calls reset on retry", async () => {
    const error = Object.assign(new Error("boom"), { digest: "abc" });
    const reset = vi.fn();
    render(<GlobalError error={error} reset={reset} />);

    expect(screen.getByText("An unexpected error occurred loading Jovra.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalled();
  });
});
