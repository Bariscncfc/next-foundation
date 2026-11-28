// Monorepo ESLint flat configuration: workspace packages, scripts, and root configuration files.
//
// Not linted here (each has its own gate):
//   - templates/base: self-contained config, linted through its materialized copy (apps/playground).
//   - apps/playground: generated from templates/base; linted by its own `lint` script (not twice).
//   - quality-fixtures/cases: intentionally invalid inputs, linted on demand by the fixture suites.
import { nodeConfig, workspaceBoundaries } from "@next-foundation/config/eslint";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores([
    "**/node_modules/**",
    "**/dist/**",
    "**/.next/**",
    "**/coverage/**",
    "templates/base/**",
    "apps/playground/**",
    "quality-fixtures/cases/**",
    ".husky/_/**",
  ]),
  ...nodeConfig({ tsconfigRootDir: import.meta.dirname }),
  ...workspaceBoundaries(),
]);
