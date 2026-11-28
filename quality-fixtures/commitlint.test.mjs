// Commitlint fixtures: valid and invalid Conventional Commit messages against both the monorepo
// config and the canonical template config (which standalone applications receive).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, test } from "node:test";

const repoRoot = path.resolve(import.meta.dirname, "..");
const commitlintBin = path.join(repoRoot, "node_modules", ".bin", "commitlint");

const configs = {
  "monorepo config": path.join(repoRoot, "commitlint.config.mjs"),
  "template config": path.join(repoRoot, "templates", "base", "commitlint.config.mjs"),
};

const types = [
  "feat",
  "fix",
  "docs",
  "refactor",
  "test",
  "chore",
  "perf",
  "ci",
  "build",
  "style",
  "revert",
];

const valid = [
  "feat(tooling): establish code quality and developer experience standards",
  "fix: handle request timeout",
  "chore(deps): update dependencies",
  "feat(api)!: drop the legacy endpoint",
  ...types.map((type) => `${type}: update the thing`),
];

const invalid = [
  ["no type", "added the thing"],
  ["unknown type", "feature: add the thing"],
  ["unlisted type", "wip: add the thing"],
  ["uppercase type", "Feat: add the thing"],
  ["empty subject", "feat:"],
  ["sentence-case subject", "feat: Add the thing"],
  ["trailing period", "feat: add the thing."],
  ["header over 72 characters", `feat: ${"a".repeat(80)}`],
  ["empty message", ""],
];

function lint(configPath, message) {
  return spawnSync(commitlintBin, ["--config", configPath], {
    cwd: repoRoot,
    input: message,
    encoding: "utf8",
  });
}

for (const [name, configPath] of Object.entries(configs)) {
  describe(`commitlint (${name})`, () => {
    for (const message of valid) {
      test(`accepts: ${message}`, () => {
        const result = lint(configPath, message);
        assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
      });
    }

    for (const [reason, message] of invalid) {
      test(`rejects (${reason}): ${message.slice(0, 40)}`, () => {
        const result = lint(configPath, message);
        assert.notEqual(result.status, 0, "expected commitlint to reject the message");
      });
    }
  });
}
