// Fixtures for the canonical template's ESLint configuration: architecture boundaries, import
// rules, path aliases, server/client guards, React/accessibility rules, and type-aware TypeScript
// rules. Each fixture proves that a specific rule fails (negative) or stays quiet (positive).
//
// The fixtures never touch templates/base. They are overlaid onto a throw-away copy of the template
// in the system temp directory, which reuses the dependencies installed for apps/playground.
// Prerequisite: `pnpm playground:materialize && pnpm install`.
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";

import { ESLint } from "eslint";

import { templateRoot as templateDir } from "./composed-template.mjs";
import { listFixtureFiles, registerFixtureTests } from "./helpers.mjs";

const repoRoot = path.resolve(import.meta.dirname, "..");
const overlayDir = path.join(import.meta.dirname, "cases", "template");
const installedModules = path.join(repoRoot, "apps", "playground", "node_modules");

assert.ok(
  existsSync(path.join(installedModules, "eslint-plugin-boundaries")),
  "Template dependencies are not installed. Run `pnpm playground:materialize && pnpm install` first.",
);

const prefix = "next-foundation-template-fixtures-";
// Real paths: on macOS the temp directory is a symlink, and ESM reports real paths.
const tempRoot = realpathSync(os.tmpdir());
const workDir = realpathSync(mkdtempSync(path.join(tempRoot, prefix)));
after(() => {
  // Only ever delete the directory created above.
  if (path.dirname(workDir) === tempRoot && path.basename(workDir).startsWith(prefix)) {
    rmSync(workDir, { recursive: true, force: true });
  }
});

const skipped = new Set(["node_modules", ".next", ".husky", ".vscode"]);
cpSync(templateDir, workDir, {
  recursive: true,
  filter: (source) => !skipped.has(path.basename(source)),
});
cpSync(overlayDir, workDir, { recursive: true });
symlinkSync(installedModules, path.join(workDir, "node_modules"), "dir");

await registerFixtureTests({
  eslint: new ESLint({ cwd: workDir }),
  cwd: workDir,
  files: listFixtureFiles(overlayDir),
});
