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
  plugins: ["prettier-plugin-tailwindcss"],
  // Tailwind CSS v4 has no JavaScript config file: point the plugin at the CSS entry point.
  tailwindStylesheet: "./src/styles/globals.css",
  tailwindFunctions: ["cn", "clsx", "cva"],
};

export default config;
