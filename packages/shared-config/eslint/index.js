// Reusable ESLint flat-config building blocks for Next Foundation workspace packages.
//
// These presets are for the monorepo only. `templates/base` ships its own self-contained
// `eslint.config.mjs` and never imports this package (generated apps must stay standalone).
// This package is configuration: it must not depend on any implementation package.
import { createRequire } from "node:module";

import js from "@eslint/js";
import prettier from "eslint-config-prettier/flat";
import importPlugin from "eslint-plugin-import";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import globals from "globals";
import tseslint from "typescript-eslint";

const require = createRequire(import.meta.url);
const typescriptParserPath = createRequire(require.resolve("typescript-eslint")).resolve(
  "@typescript-eslint/parser",
);

const typescriptFiles = ["**/*.{ts,mts,cts}"];
const scriptFiles = ["**/*.{js,mjs,cjs}"];

/** Applies `files` to every entry of a shareable config array. */
function scoped(configs, files) {
  return configs.map((config) => ({ ...config, files }));
}

/** TypeScript parser without type information (syntax only). */
export function typescriptParser() {
  return scoped([tseslint.configs.base], typescriptFiles);
}

/** Import cycles and import ordering. Needs no type information. */
export function importHygiene() {
  return [
    {
      files: [...typescriptFiles, ...scriptFiles],
      plugins: { import: importPlugin, "simple-import-sort": simpleImportSort },
      settings: {
        // eslint-plugin-import parses imported files itself; it needs the TypeScript parser and a
        // resolver that understands tsconfig paths. Absolute paths avoid relying on hoisting.
        "import/parsers": { [typescriptParserPath]: [".ts", ".mts", ".cts"] },
        "import/resolver": {
          [require.resolve("eslint-import-resolver-typescript")]: { alwaysTryTypes: true },
        },
      },
      rules: {
        "import/no-cycle": "error",
        "simple-import-sort/imports": [
          "error",
          { groups: [["^\\u0000"], ["^node:"], ["^@?\\w"], ["^\\."]] },
        ],
        "simple-import-sort/exports": "error",
      },
    },
  ];
}

/**
 * Lint rules for Node.js ESM packages, scripts, and CLIs: ESLint recommended rules, type-aware
 * typescript-eslint rules (project service), import hygiene, and Prettier compatibility.
 *
 * @param {object} options
 * @param {string} options.tsconfigRootDir Directory used to resolve the nearest `tsconfig.json`.
 */
export function nodeConfig({ tsconfigRootDir }) {
  return [
    { ...js.configs.recommended, files: [...typescriptFiles, ...scriptFiles] },
    {
      files: [...typescriptFiles, ...scriptFiles],
      languageOptions: { globals: { ...globals.node } },
    },

    // Type-aware TypeScript rules. Files outside every tsconfig are never type-checked.
    ...scoped(tseslint.configs.recommendedTypeChecked, typescriptFiles),
    {
      files: typescriptFiles,
      languageOptions: { parserOptions: { projectService: true, tsconfigRootDir } },
      rules: {
        "@typescript-eslint/no-explicit-any": "error",
        "@typescript-eslint/no-unused-vars": [
          "error",
          {
            args: "after-used",
            argsIgnorePattern: "^_",
            varsIgnorePattern: "^_",
            caughtErrors: "all",
            caughtErrorsIgnorePattern: "^_",
            ignoreRestSiblings: true,
          },
        ],
        "@typescript-eslint/consistent-type-imports": [
          "error",
          { prefer: "type-imports", fixStyle: "separate-type-imports" },
        ],
        "@typescript-eslint/no-non-null-assertion": "error",
        "@typescript-eslint/no-unnecessary-type-assertion": "error",
        "@typescript-eslint/no-floating-promises": "error",
        "@typescript-eslint/no-misused-promises": "error",
        "@typescript-eslint/await-thenable": "error",
        "@typescript-eslint/only-throw-error": "error",
        "@typescript-eslint/prefer-promise-reject-errors": "error",
        "@typescript-eslint/use-unknown-in-catch-callback-variable": "error",
      },
    },
    { files: scriptFiles, ...tseslint.configs.disableTypeChecked },
    {
      files: scriptFiles,
      rules: {
        "no-unused-vars": [
          "error",
          { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
        ],
      },
    },

    ...importHygiene(),
    {
      // Phantom dependencies: every import must be declared by the nearest package.json.
      files: [...typescriptFiles, ...scriptFiles],
      plugins: { import: importPlugin },
      rules: {
        "import/no-extraneous-dependencies": [
          "error",
          { devDependencies: ["**/*.config.{ts,mts,js,mjs}", "scripts/**", "quality-fixtures/**"] },
        ],
      },
    },

    prettier,
  ];
}

const cliPackages = [
  "create-next-foundation",
  "create-next-foundation/*",
  "next-foundation-cli",
  "next-foundation-cli/*",
];

const restrict = (group, message) => ({
  "no-restricted-imports": ["error", { patterns: [{ group, message }] }],
});

/**
 * Workspace package dependency direction (ADR-0008):
 *   create-next-foundation, next-foundation-cli  ->  generator-core  ->  (nothing internal)
 *   @next-foundation/config                      ->  (nothing internal)
 *
 * File globs are relative to the directory of the ESLint config that uses this preset. The same
 * direction is enforced for `package.json` dependencies by `scripts/check-workspace-deps.mjs`.
 */
export function workspaceBoundaries() {
  const sourceGlob = "**/*.{ts,mts,cts,js,mjs,cjs}";
  return [
    {
      files: [`packages/generator-core/${sourceGlob}`],
      rules: restrict(
        cliPackages,
        "@next-foundation/generator-core must not depend on CLI packages (ADR-0008).",
      ),
    },
    {
      files: [`packages/shared-config/${sourceGlob}`],
      rules: restrict(
        [
          ...cliPackages,
          "@next-foundation/generator-core",
          "@next-foundation/generator-core/*",
          "@next-foundation/playground",
        ],
        "@next-foundation/config must not depend on implementation packages.",
      ),
    },
    {
      files: [
        `packages/create-next-foundation/${sourceGlob}`,
        `packages/next-foundation-cli/${sourceGlob}`,
      ],
      rules: restrict(
        cliPackages,
        "CLI packages may depend on @next-foundation/generator-core, never on each other.",
      ),
    },
  ];
}
