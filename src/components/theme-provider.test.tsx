// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";

import { ThemeProvider } from "@/components/theme-provider";

beforeAll(() => {
  // jsdom doesn't implement matchMedia; next-themes reads it to resolve "system".
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

describe("ThemeProvider", () => {
  it("renders its children, passing props through to next-themes", () => {
    render(
      <ThemeProvider attribute="class">
        <p>content</p>
      </ThemeProvider>,
    );
    expect(screen.getByText("content")).toBeInTheDocument();
  });
});
