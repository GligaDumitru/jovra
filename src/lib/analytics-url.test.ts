import { describe, expect, it } from "vitest";

import { stripPrivateParams } from "./analytics-url";

const send = (url: string) => stripPrivateParams({ type: "pageview", url });

describe("stripPrivateParams", () => {
  it.each(["/verify-email", "/reset-password", "/login-link"])(
    "removes the token of an emailed link to %s",
    (path) => {
      expect(send(`https://jovra.test${path}?token=secret`)).toEqual({
        type: "pageview",
        url: `https://jovra.test${path}`,
      });
    },
  );

  it("removes an email and a name, and keeps the other values", () => {
    expect(
      send(
        "https://jovra.test/builder/new/finish?template=classic&name=Ana%20Pop&email=a%40b.com&utm_source=x",
      )?.url,
    ).toBe("https://jovra.test/builder/new/finish?template=classic&utm_source=x");
  });

  it("removes every copy of a repeated value", () => {
    expect(send("https://jovra.test/login-link?token=one&token=two")?.url).toBe(
      "https://jovra.test/login-link",
    );
  });

  it("leaves an address without private values exactly as it was", () => {
    const event = { type: "vital", url: "https://jovra.test/?utm_source=a+b&x=%7E" };
    expect(stripPrivateParams(event)).toBe(event);
  });

  it("drops an event whose address can't be read", () => {
    expect(send("not a url?token=secret")).toBeNull();
  });
});
