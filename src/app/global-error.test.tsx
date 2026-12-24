// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import GlobalError from "@/app/global-error";

afterEach(() => {
  document.cookie = "locale=; max-age=0";
});

describe("GlobalError", () => {
  it("shows a fallback message and calls reset on retry", async () => {
    const error = Object.assign(new Error("boom"), { digest: "abc" });
    const reset = vi.fn();
    render(<GlobalError error={error} reset={reset} />);

    expect(
      await screen.findByText("An unexpected error occurred loading Jovra."),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalled();
  });

  // Spec 0013: it renders outside the layout's providers, so it loads the
  // reader's catalog from the locale cookie.
  it("shows the text in the locale cookie's language", async () => {
    document.cookie = "locale=fr";
    render(<GlobalError error={new Error("boom")} reset={vi.fn()} />);

    expect(await screen.findByRole("button", { name: "Réessayer" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("fr");
  });
});
