// Architecture fixtures for workspace packages: forbidden package imports fail, allowed ones pass,
// and circular imports are detected. Runs the real shared preset (packages/shared-config).
import path from "node:path";

import { ESLint } from "eslint";

import { listFixtureFiles, registerFixtureTests } from "./helpers.mjs";

const cwd = path.join(import.meta.dirname, "cases", "workspace");

await registerFixtureTests({
  eslint: new ESLint({ cwd }),
  cwd,
  files: listFixtureFiles(cwd).filter((file) => file.startsWith("packages/")),
});
