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
  {
    name: "create-next-foundation",
    directory: "packages/create-next-foundation",
    // Commander help does not use the stub "Name\n\nUsage:" layout.
    helpPattern: /Usage: create-next-foundation/,
    unknownPattern: /unknown option/i,
  },
  {
    name: "next-foundation-cli",
    directory: "packages/next-foundation-cli",
    // Commander help does not use the stub "Name\n\nUsage:" layout.
    helpPattern: /Usage: next-foundation-cli/,
    unknownPattern: /unknown option/i,
  },
];

function runCli(directory, args) {
  const result = spawnSync(
    process.execPath,
    [path.join(repoRoot, directory, "dist", "cli.js"), ...args],
    {
      encoding: "utf8",
      env: { ...process.env, CI: "true" },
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

for (const { name, directory, helpPattern, unknownPattern } of clis) {
  const manifest = JSON.parse(readFileSync(path.join(repoRoot, directory, "package.json"), "utf8"));

  for (const flag of ["--help", "-h"]) {
    check(`${name} ${flag} prints usage and exits 0`, () => {
      const result = runCli(directory, [flag]);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, helpPattern);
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
    assert.equal(result.status, 2, result.stderr || result.stdout);
    assert.match(result.stderr, unknownPattern);
  });
}

process.exitCode = failures === 0 ? 0 : 1;
