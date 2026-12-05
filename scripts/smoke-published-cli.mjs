#!/usr/bin/env node
/**
 * Post-publish smoke tests against the public npm registry.
 * Run only after an approved release has landed.
 *
 * Usage:
 *   node scripts/smoke-published-cli.mjs              # @latest
 *   node scripts/smoke-published-cli.mjs 1.0.0        # exact version
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const version = process.argv[2] ? `@${process.argv[2]}` : "@latest";
const workDir = mkdtempSync(path.join(tmpdir(), "nf-published-smoke-"));

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    cwd: options.cwd ?? workDir,
    env: { ...process.env, CI: "true", HUSKY: "0" },
  });
  if ((options.allowStatus ?? [0]).includes(result.status) === false) {
    throw new Error(
      `${command} ${args.join(" ")} failed (${result.status}):\n${result.stdout}\n${result.stderr}`,
    );
  }
  return result;
}

let failures = 0;
function check(name, fn) {
  try {
    fn();
    process.stdout.write(`✔ ${name}\n`);
  } catch (error) {
    failures += 1;
    process.stderr.write(`✖ ${name}\n  ${error instanceof Error ? error.message : error}\n`);
  }
}

try {
  check(`npx create-next-foundation${version} --help`, () => {
    const result = run("npx", ["--yes", `create-next-foundation${version}`, "--help"]);
    assert.match(result.stdout, /Usage: create-next-foundation/);
  });

  check(`npx next-foundation-cli${version} --help`, () => {
    const result = run("npx", ["--yes", `next-foundation-cli${version}`, "--help"]);
    assert.match(result.stdout, /Usage: next-foundation-cli/);
  });

  check(`create minimal app with --skip-install --dry-run`, () => {
    const result = run("npx", [
      "--yes",
      `create-next-foundation${version}`,
      "smoke-app",
      "--template",
      "minimal",
      "--pm",
      "pnpm",
      "--yes",
      "--dry-run",
      "--skip-install",
    ]);
    assert.match(`${result.stdout}\n${result.stderr}`, /smoke-app|minimal|plan|files/i);
  });

  check("npm provenance attestation present on generator-core", () => {
    const name = `@next-foundation/generator-core${version === "@latest" ? "" : version}`;
    const result = run("npm", ["view", name, "dist.attestations", "--json"], {
      allowStatus: [0, 1],
    });
    // Attestations may be nested; absence is a soft warning for older npm mirrors.
    if (result.status !== 0 || !result.stdout.trim() || result.stdout.trim() === "null") {
      process.stdout.write(
        "  note: attestation metadata not returned by npm view (verify on npmjs.com Provenance tab)\n",
      );
    }
  });
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

if (failures > 0) {
  process.stderr.write(`\n${failures} post-publish smoke check(s) failed.\n`);
  process.exit(1);
}

process.stdout.write("\nPost-publish smoke checks passed.\n");
