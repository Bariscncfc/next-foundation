// Runs only against staged files (see .husky/pre-commit). It never type-checks or builds the whole
// workspace: those gates run in `pnpm check` and in CI.
//
// templates/base and playground-overlay are excluded from the root ESLint/Prettier configs because
// they are validated through their materialized copy (apps/playground), which has the template's
// own dependencies installed. Their staged files are therefore formatted with the playground's
// Prettier setup; ESLint for them runs in `pnpm lint` and CI.
//
// The Tailwind plugin resolves `tailwindStylesheet` relative to the formatted file, and the
// template's stylesheet imports packages (`tw-animate-css`, `shadcn/tailwind.css`) that are only
// installed in the playground. The playground's copy of the stylesheet is therefore passed
// explicitly so those imports resolve.
import path from "node:path";

const templateFiles =
  "{templates/base,playground-overlay}/**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts,json,css,yml,yaml}";
const playgroundDir = path.join(import.meta.dirname, "apps", "playground");
const playgroundStylesheet = path.join(playgroundDir, "src", "styles", "globals.css");

/** @type {import("lint-staged").Configuration} */
const config = {
  "*.{js,mjs,cjs,ts,mts,cts}": [
    "eslint --fix --max-warnings 0 --no-warn-ignored",
    "prettier --write",
  ],
  "*.{json,css,yml,yaml}": ["prettier --write"],
  [templateFiles]: (files) => {
    const relative = files.map((file) => JSON.stringify(path.relative(playgroundDir, file)));
    return `pnpm --filter @next-foundation/playground --fail-if-no-match exec prettier --config prettier.config.mjs --tailwind-stylesheet ${JSON.stringify(playgroundStylesheet)} --write ${relative.join(" ")}`;
  },
};

export default config;
