// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { useHydrated } from "@/lib/hooks/use-hydrated";

function Probe() {
  return <span data-testid="probe">{useHydrated() ? "ready" : "starting"}</span>;
}

describe("useHydrated", () => {
  it("is false in the server render", () => {
    expect(renderToString(<Probe />)).toContain("starting");
  });

  it("is true once mounted in the browser", () => {
    render(<Probe />);
    expect(screen.getByTestId("probe").textContent).toBe("ready");
  });
});
