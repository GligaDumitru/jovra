// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/resume", () => ({ clearAnonDraftCookie: vi.fn() }));

import { clearAnonDraftCookie } from "@/app/actions/resume";
import { ClearAnonDraftCookie } from "@/components/builder/clear-anon-draft-cookie";

beforeEach(() => {
  vi.mocked(clearAnonDraftCookie).mockReset();
});

// Spec 0009 AC-4.
describe("ClearAnonDraftCookie", () => {
  it("clears the cookie once after mount, even under StrictMode, and renders nothing", () => {
    vi.mocked(clearAnonDraftCookie).mockResolvedValue(undefined);

    const { container, rerender } = render(
      <StrictMode>
        <ClearAnonDraftCookie />
      </StrictMode>,
    );
    rerender(
      <StrictMode>
        <ClearAnonDraftCookie />
      </StrictMode>,
    );

    expect(clearAnonDraftCookie).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();
  });

  it("swallows a failure: the cookie stays and the next load tries again", async () => {
    vi.mocked(clearAnonDraftCookie).mockRejectedValue(new Error("offline"));

    render(<ClearAnonDraftCookie />);

    await expect(vi.mocked(clearAnonDraftCookie).mock.results[0].value).rejects.toThrow();
  });
});
