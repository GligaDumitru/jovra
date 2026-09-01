// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AuthShell } from "@/components/auth/auth-shell";

describe("AuthShell", () => {
  it("renders its children inside the centred column", () => {
    render(
      <AuthShell>
        <p>Form content</p>
      </AuthShell>,
    );
    expect(screen.getByText("Form content")).toBeInTheDocument();
  });
});
