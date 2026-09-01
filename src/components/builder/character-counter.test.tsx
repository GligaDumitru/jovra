// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CharacterCounter } from "@/components/builder/character-counter";

describe("CharacterCounter", () => {
  it("shows the current length over the max", () => {
    render(<CharacterCounter value="hello" max={100} />);
    expect(screen.getByText("5 / 100 characters")).toBeInTheDocument();
  });

  it("does not use the amber over-limit color when under the max", () => {
    render(<CharacterCounter value="short" max={100} />);
    expect(screen.getByText("5 / 100 characters")).not.toHaveClass("text-amber-600");
  });

  it("uses the amber over-limit color when over the max", () => {
    render(<CharacterCounter value={"a".repeat(101)} max={100} />);
    expect(screen.getByText("101 / 100 characters")).toHaveClass("text-amber-600");
  });

  it("is exactly at the max without triggering the over-limit style", () => {
    render(<CharacterCounter value={"a".repeat(100)} max={100} />);
    expect(screen.getByText("100 / 100 characters")).not.toHaveClass("text-amber-600");
  });

  it("handles an empty value", () => {
    render(<CharacterCounter value="" max={100} />);
    expect(screen.getByText("0 / 100 characters")).toBeInTheDocument();
  });
});
