import { describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import fr from "../../../messages/fr.json";
import ro from "../../../messages/ro.json";

// Spec 0011, AC-9: every message the app can show in English exists in each
// other catalog, so a server error never falls back to a key name.

type Catalog = { [key: string]: string | Catalog };

function keys(catalog: Catalog, prefix = ""): string[] {
  return Object.entries(catalog).flatMap(([key, value]) =>
    typeof value === "string" ? [`${prefix}${key}`] : keys(value, `${prefix}${key}.`),
  );
}

// The `{name}` arguments a message uses; a translation must use the same.
function placeholders(text: string): string[] {
  return [...new Set(text.match(/\{(\w+)[,}]/g) ?? [])].sort();
}

function lookup(catalog: Catalog, key: string): string | undefined {
  const value = key
    .split(".")
    .reduce<string | Catalog | undefined>(
      (node, part) => (typeof node === "object" ? node[part] : undefined),
      catalog,
    );
  return typeof value === "string" ? value : undefined;
}

const english = keys(en);

describe.each([
  ["es", es],
  ["fr", fr],
  ["ro", ro],
] as const)("the %s catalog", (_, catalog) => {
  it("has every key in messages/en.json", () => {
    expect(english.filter((key) => lookup(catalog, key) === undefined)).toEqual([]);
  });

  it("uses the same placeholders as English", () => {
    const mismatched = english.filter((key) => {
      const text = lookup(catalog, key);
      return (
        text !== undefined && placeholders(text).join() !== placeholders(lookup(en, key)!).join()
      );
    });
    expect(mismatched).toEqual([]);
  });
});
