// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import NotFound from "@/app/not-found";

describe("NotFound", () => {
  it("shows the 404 message and a link back home", () => {
    render(<NotFound />);
    expect(screen.getByText("This page didn't make the cut")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back home" })).toHaveAttribute("href", "/");
  });
});
