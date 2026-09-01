import { describe, expect, it } from "vitest";

import { formatMessage } from "@/lib/i18n/format";

describe("formatMessage", () => {
  it("substitutes a single placeholder", () => {
    expect(formatMessage("Hello {name}", { name: "Ana" })).toBe("Hello Ana");
  });

  it("substitutes multiple placeholders", () => {
    expect(formatMessage("{a} and {b}", { a: "one", b: "two" })).toBe("one and two");
  });

  it("substitutes a numeric value by stringifying it", () => {
    expect(formatMessage("Resend code ({seconds}s)", { seconds: 30 })).toBe("Resend code (30s)");
  });

  it("substitutes the same placeholder repeated more than once", () => {
    expect(formatMessage("{x}-{x}", { x: "a" })).toBe("a-a");
  });

  it("leaves an unmatched placeholder untouched", () => {
    expect(formatMessage("Hi {name}, {missing}", { name: "Ana" })).toBe("Hi Ana, {missing}");
  });

  it("returns the template unchanged when it has no placeholders", () => {
    expect(formatMessage("plain text", { unused: "x" })).toBe("plain text");
  });

  it("does not touch braces that aren't a bare word token", () => {
    expect(formatMessage("literal {} braces", {})).toBe("literal {} braces");
  });
});
