// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { JovraLockup, JovraMark, JovraTile } from "@/components/brand/jovra-mark";

describe("JovraMark", () => {
  it("renders flat opacity for sizes below 32px", () => {
    const { container } = render(<JovraMark size={20} />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("width", "20");
    const rects = container.querySelectorAll("rect");
    expect(rects[0]).toHaveAttribute("opacity", "1");
  });

  it("renders stepped opacity for sizes 32px and above", () => {
    const { container } = render(<JovraMark size={32} />);
    const rects = container.querySelectorAll("rect");
    expect(rects[0]).toHaveAttribute("opacity", "0.45");
    expect(rects[1]).toHaveAttribute("opacity", "0.7");
  });

  it("forces flat opacity when flat is explicitly set, regardless of size", () => {
    const { container } = render(<JovraMark size={48} flat />);
    const rects = container.querySelectorAll("rect");
    expect(rects[0]).toHaveAttribute("opacity", "1");
  });
});

describe("JovraLockup", () => {
  it("renders the mark alongside the Jovra wordmark", () => {
    const { container, getByText } = render(<JovraLockup size={24} />);
    expect(container.querySelector("svg")).toBeInTheDocument();
    expect(getByText("Jovra")).toBeInTheDocument();
  });
});

describe("JovraTile", () => {
  it("renders the mark inside a sized tile", () => {
    const { container } = render(<JovraTile size={64} />);
    const tile = container.firstElementChild as HTMLElement;
    expect(tile).toHaveStyle({ width: "64px", height: "64px" });
    expect(container.querySelector("svg")).toBeInTheDocument();
  });
});
