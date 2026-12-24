// @vitest-environment jsdom
import { render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.unmock("@/lib/i18n/ui-text-context");

import { UiTextProvider, makeUiText, useUiText } from "./ui-text-context";

const value = {
  locale: "fr",
  messages: {
    Builder: { greeting: "Bonjour {name}", count: "{n, plural, one {# poste} other {# postes}}" },
  },
};

describe("useUiText", () => {
  it("reads text from the provider and fills values", () => {
    function Probe() {
      const t = useUiText("Builder");
      return (
        <p>
          {t("greeting", { name: "Ana" })} · {t.plural("count", "n", 2)} · {t.locale}
        </p>
      );
    }
    render(
      <UiTextProvider value={value}>
        <Probe />
      </UiTextProvider>,
    );
    expect(screen.getByText("Bonjour Ana · 2 postes · fr")).toBeInTheDocument();
  });

  it("throws without a provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useUiText("Builder"))).toThrow(/UiTextProvider/);
  });

  it("throws on a missing key, naming it", () => {
    expect(() => makeUiText(value, "Builder")("nope")).toThrow(/Builder\.nope/);
  });
});
