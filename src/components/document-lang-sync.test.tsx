// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DocumentLangSync } from "./document-lang-sync";

describe("DocumentLangSync", () => {
  it("sets <html lang> to the UI locale", () => {
    document.documentElement.lang = "en";
    const { rerender } = render(<DocumentLangSync lang="fr" />);
    expect(document.documentElement.lang).toBe("fr");
    rerender(<DocumentLangSync lang="ro" />);
    expect(document.documentElement.lang).toBe("ro");
  });
});
