import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettierConfig from "eslint-config-prettier";
import { defineConfig, globalIgnores } from "eslint/config";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Must come last — disables any ESLint stylistic rules that would
  // otherwise conflict with Prettier's own formatting decisions.
  prettierConfig,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Design-handoff reference bundles, not app source — kept in the repo
    // for backlog/handoff purposes only (see docs/brand-identity-backlog.md).
    "Jovra Brand Identity System2/**",
    "design_handoff_jovra_brand3/**",
  ]),
]);

export default eslintConfig;
