// Runs only against staged files (see .husky/pre-commit). It never type-checks or builds the whole
// workspace: those gates run in `pnpm check` and in CI.
//
// templates/base is excluded from the root ESLint/Prettier configs because it is validated through
// its materialized copy (apps/playground), which has the template's own dependencies installed.
// Its staged files are therefore formatted with the playground's Prettier setup; ESLint for the
// template runs in `pnpm lint` and CI.
import path from "node:path";

const templateFiles = "templates/base/**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts,json,css,yml,yaml}";
const playgroundDir = path.join(import.meta.dirname, "apps", "playground");

/** @type {import("lint-staged").Configuration} */
const config = {
  "*.{js,mjs,cjs,ts,mts,cts}": [
    "eslint --fix --max-warnings 0 --no-warn-ignored",
    "prettier --write",
  ],
  "*.{json,css,yml,yaml}": ["prettier --write"],
  [templateFiles]: (files) => {
    const relative = files.map((file) => JSON.stringify(path.relative(playgroundDir, file)));
    return `pnpm --filter @next-foundation/playground --fail-if-no-match exec prettier --config prettier.config.mjs --write ${relative.join(" ")}`;
  },
};

export default config;
