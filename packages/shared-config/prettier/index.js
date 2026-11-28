// Shared Prettier options for the Next Foundation monorepo. `templates/base` ships its own
// self-contained `prettier.config.mjs` (it additionally sorts Tailwind CSS classes) and never
// imports this package.

/** @type {import("prettier").Config} */
const config = {
  printWidth: 100,
  tabWidth: 2,
  useTabs: false,
  semi: true,
  // Double quotes match the documented examples and the existing code base.
  singleQuote: false,
  trailingComma: "all",
  endOfLine: "lf",
};

export default config;
