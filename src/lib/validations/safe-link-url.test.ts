import { describe, expect, it } from "vitest";

import { safeLinkUrl } from "@/lib/validations/resume";

// Spec 0005, AC-6 and AC-15.
describe("safeLinkUrl", () => {
  it.each([
    ["javascript:alert(1)", null],
    ["JaVaScRiPt:alert(1)", null],
    ["java\tscript:alert(1)", null],
    ["java\nscript:alert(1)", null],
    ["\u0001javascript:alert(1)", null],
    [" javascript:alert(1)", null],
    ["data:text/html,<script>x</script>", null],
    ["vbscript:msgbox", null],
    ["mailto:a@b.co", null],
    ["tel:123", null],
    ["ftp://files.example.com", null],
    ["https://ok.com", "https://ok.com"],
    [" https://ok.com", "https://ok.com"],
    ["HTTP://OK.COM/path", "HTTP://OK.COM/path"],
    ["http://ok.com", "http://ok.com"],
    ["example.com", "https://example.com"],
    ["example.com:8080/x", "https://example.com:8080/x"],
    ["localhost:3000", "https://localhost:3000"],
    ["localhost:3000?q=1", "https://localhost:3000?q=1"],
    ["linkedin.com/in/ada", "https://linkedin.com/in/ada"],
    ["", ""],
    ["   ", ""],
  ])("%j becomes %j", (raw, expected) => {
    expect(safeLinkUrl(raw)).toBe(expected);
  });

  it("does not take a scheme followed by letters for a port", () => {
    expect(safeLinkUrl("javascript:1alert")).toBeNull();
    expect(safeLinkUrl("host:80abc")).toBeNull();
  });

  it("needs a dot or localhost before a port, so word:digits stays a scheme", () => {
    expect(safeLinkUrl("foo:99")).toBeNull();
    expect(safeLinkUrl("sub.example.co.uk:443/x")).toBe("https://sub.example.co.uk:443/x");
  });
});
