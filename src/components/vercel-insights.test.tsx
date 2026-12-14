// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { stripPrivateParams } from "@/lib/analytics-url";

import { VercelInsights } from "./vercel-insights";

const { analytics, speedInsights } = vi.hoisted(() => ({
  analytics: vi.fn(() => null),
  speedInsights: vi.fn(() => null),
}));
vi.mock("@vercel/analytics/next", () => ({ Analytics: analytics }));
vi.mock("@vercel/speed-insights/next", () => ({ SpeedInsights: speedInsights }));

it("filters the address in both Analytics and Speed Insights", () => {
  render(<VercelInsights />);

  for (const component of [analytics, speedInsights]) {
    expect(component).toHaveBeenCalledWith({ beforeSend: stripPrivateParams }, undefined);
  }
});
