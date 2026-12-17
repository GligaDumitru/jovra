import { describe, expect, it, vi } from "vitest";

const factory = vi.hoisted(() => vi.fn());
vi.mock("dompurify", () => ({ default: factory }));

import { cleanHtml } from "@/lib/clean-html";

// On the server (no `window`) the browser wall passes through: server
// renders read their data through `sanitizeStoredResume` (spec 0007, AC-8).
describe("cleanHtml on the server", () => {
  it("returns the input unchanged and never creates a DOMPurify instance", () => {
    const html = '<p onclick="x">Hi</p><script>x</script>';
    expect(typeof window).toBe("undefined");
    expect(cleanHtml(html)).toBe(html);
    expect(factory).not.toHaveBeenCalled();
  });
});
