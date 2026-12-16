import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.mock("@/i18n/request", () => ({ LOCALE_COOKIE: "locale" }));

import { renderCookieHeader } from "./render-cookies";

describe("renderCookieHeader", () => {
  // covers: spec 0006 AC-6
  it.each([
    ["the plain session cookie (http)", "authjs.session-token=abc", "authjs.session-token=abc"],
    [
      "the secure session cookie (https)",
      "__Secure-authjs.session-token=abc",
      "__Secure-authjs.session-token=abc",
    ],
    [
      "a chunked session",
      "__Secure-authjs.session-token.0=aa; __Secure-authjs.session-token.1=bb",
      "__Secure-authjs.session-token.0=aa; __Secure-authjs.session-token.1=bb",
    ],
    ["the anon draft cookie", "jovra_anon_draft=xyz", "jovra_anon_draft=xyz"],
    ["the locale", "locale=ro", "locale=ro"],
    ["a value holding =", "authjs.session-token=a=b==", "authjs.session-token=a=b=="],
    [
      "only the kept ones, in their order",
      "_ga=GA1; locale=fr;  authjs.session-token=abc ;theme=dark; jovra_anon_draft=x",
      "locale=fr; authjs.session-token=abc; jovra_anon_draft=x",
    ],
  ])("keeps %s", (_, header, expected) => {
    expect(renderCookieHeader(header)).toBe(expected);
  });

  // covers: spec 0006 AC-6
  it.each([
    ["an analytics cookie", "_ga=GA1.2.3"],
    ["the CSRF token", "authjs.csrf-token=abc"],
    ["the callback url", "__Secure-authjs.callback-url=https%3A%2F%2Fx"],
    ["a two digit chunk", "authjs.session-token.10=abc"],
    ["a lookalike prefix", "xauthjs.session-token=abc"],
    ["a lookalike suffix", "locale2=ro"],
    ["a case change", "Locale=ro"],
    ["a part with no name", "=abc"],
    ["a part with no =", "authjs.session-token"],
  ])("drops %s", (_, header) => {
    expect(renderCookieHeader(header)).toBeNull();
  });

  // covers: spec 0006 AC-6
  it.each([[null], [undefined], [""]])("returns null for %s", (header) => {
    expect(renderCookieHeader(header)).toBeNull();
  });

  // covers: spec 0006 AC-6. The kept names are Auth.js's defaults; a custom
  // `cookies` option in src/auth.ts would rename the session cookie and
  // silently sign every export out.
  it("matches the cookie names src/auth.ts actually uses", () => {
    const authConfig = readFileSync(path.resolve(__dirname, "../../auth.ts"), "utf8");
    expect(authConfig).not.toMatch(/\bcookies\s*:/);
  });
});
