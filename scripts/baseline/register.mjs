import { registerHooks } from "node:module";

// e2e/env.ts loads .env.local into process.env. Taken before that happens
// (this file is preloaded), so the unit tests run as `pnpm test` would,
// without real keys in their environment.
export const startEnv = { ...process.env };

// Node strips the types from .ts files by itself but, unlike the bundler
// resolution the rest of the repo is written for, it won't guess a missing
// extension. This adds that one step, so the scripts can reuse the e2e
// modules (env, seed, models) as they are, with no TypeScript runner.
const srcUrl = new URL("../../src/", import.meta.url);
const mongooseShimUrl = new URL("mongoose-named.mjs", import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const parent = context.parentURL ?? "";
    // Packages resolve their own files their own way.
    if (!parent.endsWith(".ts") || parent.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier === "mongoose") {
      return nextResolve(mongooseShimUrl, context);
    }
    const target = specifier.startsWith("@/")
      ? new URL(specifier.slice(2), srcUrl).href
      : specifier;
    const isOwnModule = target.startsWith(".") || target.startsWith("file:");
    return nextResolve(isOwnModule && !/\.[a-z]+$/.test(target) ? `${target}.ts` : target, context);
  },
});
