// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { enUiText } from "@/lib/test/translations";
import fr from "../../../messages/fr.json";

// vitest.setup.ts mocks useAppText with an English fallback; test the real one.
const { AppTextProvider, AppTextSync, lastAppText, useAppText } =
  await vi.importActual<typeof import("./app-text")>("./app-text");

function CloseLabel() {
  return <span>{useAppText("Common")("close")}</span>;
}

describe("app text", () => {
  it("starts in English, then switches every reader to the synced locale", () => {
    const { rerender } = render(
      <AppTextProvider initial={enUiText}>
        <CloseLabel />
      </AppTextProvider>,
    );
    expect(screen.getByText("Close")).toBeInTheDocument();

    const french = { locale: "fr", messages: fr as never };
    act(() => {
      rerender(
        <AppTextProvider initial={enUiText}>
          <CloseLabel />
          <AppTextSync value={french} />
        </AppTextProvider>,
      );
    });
    expect(screen.getByText(fr.Common.close)).toBeInTheDocument();
    expect(lastAppText()?.locale).toBe("fr");
  });

  it("refuses to render without a provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<CloseLabel />)).toThrow("useAppText needs an <AppTextProvider>");
  });
});
