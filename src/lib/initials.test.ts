import { describe, expect, it } from "vitest";

import { initialsFromName, initialsFromNameOrEmail } from "@/lib/initials";

describe("initialsFromName", () => {
  it("takes the first and last initial of a two-part name", () => {
    expect(initialsFromName("Ada Lovelace")).toBe("AL");
  });

  it("skips the middle names", () => {
    expect(initialsFromName("Johann Sebastian Bach")).toBe("JB");
  });

  it("returns a single letter for a one-word name", () => {
    expect(initialsFromName("Cher")).toBe("C");
  });

  it("uppercases a lowercase name", () => {
    expect(initialsFromName("ada lovelace")).toBe("AL");
  });

  it("collapses extra whitespace, tabs and newlines", () => {
    expect(initialsFromName("  Ada \t\n  Lovelace  ")).toBe("AL");
  });

  it("keeps accented letters rather than stripping them", () => {
    expect(initialsFromName("Álvaro Ñuñez")).toBe("ÁÑ");
  });

  it("handles a hyphenated given name as one word", () => {
    expect(initialsFromName("Anne-Marie Smith")).toBe("AS");
  });

  // str[0] would return a lone surrogate here and render as a replacement
  // character; iterating code points keeps the character intact.
  it("takes a whole code point when the first letter is outside the BMP", () => {
    expect(initialsFromName("𝐀da 𝐋ovelace")).toBe("𝐀𝐋");
  });

  it("returns an empty string for an empty name", () => {
    expect(initialsFromName("")).toBe("");
  });

  it("returns an empty string for a whitespace-only name", () => {
    expect(initialsFromName("   ")).toBe("");
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
  ])("returns an empty string for %s", (_label, value) => {
    expect(initialsFromName(value)).toBe("");
  });
});

describe("initialsFromNameOrEmail", () => {
  it("prefers the name when one exists", () => {
    expect(initialsFromNameOrEmail("Ada Lovelace", "ada@example.com")).toBe("AL");
  });

  it("falls back to the email when the name is null", () => {
    expect(initialsFromNameOrEmail(null, "ada@example.com")).toBe("AD");
  });

  it("falls back to the email when the name is whitespace-only", () => {
    expect(initialsFromNameOrEmail("   ", "ada@example.com")).toBe("AD");
  });

  // The old inline version sliced the raw address, so a single-character
  // local part produced "A@" — punctuation in an avatar.
  it("reads the local part, not the raw address", () => {
    expect(initialsFromNameOrEmail(null, "a@example.com")).toBe("A");
  });

  it("uppercases the email fallback", () => {
    expect(initialsFromNameOrEmail(null, "gligadumitru98@gmail.com")).toBe("GL");
  });

  it("never returns an empty string for a usable email", () => {
    expect(initialsFromNameOrEmail(null, "zz@example.com")).not.toBe("");
  });

  it("returns an empty string when both the name and email are empty", () => {
    expect(initialsFromNameOrEmail(null, "")).toBe("");
  });
});
