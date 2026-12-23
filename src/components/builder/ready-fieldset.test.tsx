// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ReadyFieldset } from "@/components/builder/ready-fieldset";

describe("ReadyFieldset", () => {
  it("is disabled and busy in the server HTML, with no ready marker", () => {
    const html = renderToString(
      <ReadyFieldset>
        <input aria-label="Full name" defaultValue="Ada" />
      </ReadyFieldset>,
    );
    expect(html).toContain("disabled");
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain("data-builder-ready");
    expect(html).toContain('value="Ada"');
  });

  it("unlocks and marks itself ready once mounted", () => {
    const { container } = render(
      <ReadyFieldset>
        <input aria-label="Full name" />
      </ReadyFieldset>,
    );
    const fieldset = container.querySelector("fieldset")!;
    expect(fieldset.disabled).toBe(false);
    expect(fieldset.getAttribute("aria-busy")).toBe("false");
    expect(fieldset.hasAttribute("data-builder-ready")).toBe(true);
    expect(screen.getByLabelText("Full name")).toBeEnabled();
  });
});
