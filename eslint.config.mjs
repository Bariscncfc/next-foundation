// Monorepo ESLint flat configuration: workspace packages, scripts, and root configuration files.
//
// Not linted here (each has its own gate):
//   - templates/base: self-contained config, linted through its materialized copy (apps/playground).
//   - apps/playground: generated from templates/base; linted by its own `lint` script (not twice).
//   - playground-overlay: playground-only files, linted with the template config inside the playground.
//   - packages/generator-core/assets: build/prepack copy of templates/modules/profiles (ADR-0009);
//     same sources as templates/** / modules/*/files/** — not a second lint target.
//   - quality-fixtures/cases: intentionally invalid inputs, linted on demand by the fixture suites.
import { nodeConfig, workspaceBoundaries } from "@next-foundation/config/eslint";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores([
    "**/node_modules/**",
    "**/dist/**",
    "**/.next/**",
    "**/coverage/**",
    "templates/**",
    "modules/*/files/**",
    "packages/generator-core/assets/**",
    "apps/playground/**",
    "playground-overlay/**",
    "quality-fixtures/cases/**",
    ".husky/_/**",
  ]),
  ...nodeConfig({ tsconfigRootDir: import.meta.dirname }),
  ...workspaceBoundaries(),
]);
