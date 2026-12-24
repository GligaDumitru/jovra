// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", async () => {
  const { enTranslations } = await import("@/lib/test/translations");
  return {
    getLocale: vi.fn(async () => "en"),
    getTranslations: vi.fn(async (opts: { namespace?: string }) => enTranslations(opts.namespace)),
  };
});

import NotFound from "@/app/not-found";

// The page is a Suspense boundary around an async body; render the body.
async function renderBody(locale?: string) {
  const boundary = NotFound() as ReactElement<{ fallback: ReactElement<{ locale?: string }> }>;
  const Body = boundary.props.fallback.type as (props: {
    locale?: string;
  }) => Promise<ReactElement>;
  render(await Body({ locale }));
}

describe("NotFound", () => {
  it("shows the 404 message and a link back home", async () => {
    await renderBody();
    expect(screen.getByText("This page didn't make the cut")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back home" })).toHaveAttribute("href", "/");
  });
});
