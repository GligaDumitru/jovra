import { describe, expect, it } from "vitest";

import {
  filterDataColor,
  filterStyle,
  HEX_COLOR,
  rewriteProtocolRelativeHref,
} from "@/lib/html-allowlist";

describe("filterStyle (spec 0007, AC-8)", () => {
  it.each([
    ["span", "color:#f00", "color:#f00"],
    ["span", "color:#f00;position:fixed", "color:#f00"],
    ["span", "COLOR: #F00 ;", "color:#F00"],
    ["span", "color:#f00 !important", null],
    ["span", "color:url(x)", null],
    ["span", "color:expression(alert(1))", null],
    ["span", "color:#f00;color:#0f0", "color:#f00"],
    ["span", "color:red;color:#0f0", "color:#0f0"],
    ["span", "color:#f00/*x*/", null],
    ["span", "/*;*/color:#f00", null],
    ["span", "background-color:#ff0", null],
    ["span", "", null],
    ["span", "color", null],
    ["span", ":#f00", null],
    ["SPAN", "color:#f00", "color:#f00"],
    ["mark", "background-color:#ff0;color:inherit", "background-color:#ff0"],
    ["mark", "color:#ff0", null],
    ["p", "color:#f00", null],
    ["a", "color:#f00", null],
  ])("filterStyle(%j, %j) is %j", (tag, value, expected) => {
    expect(filterStyle(tag, value)).toBe(expected);
  });

  it("never treats an inherited object key as an allowed property", () => {
    expect(filterStyle("span", "constructor:#f00;__proto__:#f00")).toBeNull();
  });

  it("is stable on its own output", () => {
    const once = filterStyle("span", "COLOR: #F00 ; color:#0f0");
    expect(once).toBe("color:#F00");
    expect(filterStyle("span", once!)).toBe(once);
  });

  it("keeps no regex state between calls", () => {
    expect(HEX_COLOR.flags).not.toMatch(/[gy]/);
    expect(filterStyle("span", "color:#f00")).toBe("color:#f00");
    expect(filterStyle("span", "color:#f00")).toBe("color:#f00");
  });
});

describe("rewriteProtocolRelativeHref", () => {
  it.each([
    ["//evil.com", "https://evil.com"],
    ["\\\\evil.com", "https://evil.com"],
    ["/\\evil.com", "https://evil.com"],
    ["  //evil.com", "https://evil.com"],
    ["/\t/evil.com", "https://evil.com"],
  ])("rewrites %j to %j", (href, expected) => {
    expect(rewriteProtocolRelativeHref(href)).toBe(expected);
  });

  it.each([["https://ok.com"], ["/about"], ["#top"], ["mailto:a@b.co"]])(
    "leaves %j unchanged",
    (href) => {
      expect(rewriteProtocolRelativeHref(href)).toBe(href);
    },
  );
});

describe("filterDataColor (spec 0007, AC-8)", () => {
  it.each([
    ["#ff0", "#ff0"],
    [" #FF0 ", "#FF0"],
    ["#ffff00", "#ffff00"],
  ])("keeps %j as %j", (value, expected) => {
    expect(filterDataColor(value)).toBe(expected);
  });

  it.each(["red", "rgb(1,2,3)", '"><script>x</script>', "", "#ff0;x", "#ggg"])(
    "drops %j",
    (value) => {
      expect(filterDataColor(value)).toBeNull();
    },
  );
});
