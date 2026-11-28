#!/usr/bin/env node
// Smoke-tests the built CLI entry points: help, version, and unknown-option handling.
// Run `pnpm build` first; the CLIs are executed from their `dist/` output.
//
// Usage: node scripts/smoke-cli.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const clis = [
  { name: "create-next-foundation", directory: "packages/create-next-foundation" },
  { name: "next-foundation-cli", directory: "packages/next-foundation-cli" },
];

function runCli(directory, args) {
  const result = spawnSync(
    process.execPath,
    [path.join(repoRoot, directory, "dist", "cli.js"), ...args],
    {
      encoding: "utf8",
    },
  );
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

let failures = 0;
function check(name, assertion) {
  try {
    assertion();
    process.stdout.write(`✔ ${name}\n`);
  } catch (error) {
    failures += 1;
    process.stdout.write(
      `✖ ${name}\n    ${error instanceof Error ? error.message : String(error)}\n`,
    );
  }
}

for (const { name, directory } of clis) {
  const manifest = JSON.parse(readFileSync(path.join(repoRoot, directory, "package.json"), "utf8"));

  for (const flag of ["--help", "-h"]) {
    check(`${name} ${flag} prints usage and exits 0`, () => {
      const result = runCli(directory, [flag]);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, new RegExp(`^${name}\\n`));
      assert.match(result.stdout, /Usage:/);
    });
  }

  for (const flag of ["--version", "-v"]) {
    check(`${name} ${flag} prints the package version and exits 0`, () => {
      const result = runCli(directory, [flag]);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, `${manifest.version}\n`);
    });
  }

  check(`${name} rejects an unknown option with exit code 2`, () => {
    const result = runCli(directory, ["--unknown"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /unknown option or command "--unknown"/);
  });
}

process.exitCode = failures === 0 ? 0 : 1;
