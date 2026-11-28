// Runs only against staged files (see .husky/pre-commit). It never type-checks or builds the whole
// project: those gates run in `npm run check` and in CI.
/** @type {import("lint-staged").Configuration} */
const config = {
  "*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}": ["eslint --fix --max-warnings 0", "prettier --write"],
  "*.{json,css,yml,yaml}": ["prettier --write"],
};

export default config;
