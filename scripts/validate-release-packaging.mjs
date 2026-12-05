#!/usr/bin/env node
/**
 * P25 release packaging validation (no registry publish).
 *
 * - Builds the three publishable packages
 * - Packs with pnpm into a temp directory outside the monorepo
 * - Asserts tarball hygiene (no src/, no workspace:*, no secrets, expected assets)
 * - Installs packed CLIs outside the workspace and runs --help
 * - Runs filtered `pnpm publish --dry-run` for publishable packages only
 * - Runs `pnpm exec changeset status`
 *
 * Usage: node scripts/validate-release-packaging.mjs
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const PUBLISHABLE = [
  {
    dir: "packages/generator-core",
    name: "@next-foundation/generator-core",
    tarballMatch: /next-foundation-generator-core-.*\.tgz$/,
    mustInclude: [
      "package/dist/index.js",
      "package/assets/templates/base/package.json",
      "package/LICENSE",
      "package/README.md",
    ],
    // `.env.example` in bundled templates is intentional; reject real `.env` files only.
    mustExclude: ["package/src/", "node_modules/"],
    mustExcludeExactSuffixes: ["/.env", "/.env.local"],
  },
  {
    dir: "packages/create-next-foundation",
    name: "create-next-foundation",
    tarballMatch: /create-next-foundation-.*\.tgz$/,
    mustInclude: ["package/dist/cli.js", "package/LICENSE", "package/README.md"],
    mustExclude: ["package/src/", "node_modules/"],
    mustExcludeExactSuffixes: ["/.env", "/.env.local"],
  },
  {
    dir: "packages/next-foundation-cli",
    name: "next-foundation-cli",
    tarballMatch: /next-foundation-cli-.*\.tgz$/,
    mustInclude: ["package/dist/cli.js", "package/LICENSE", "package/README.md"],
    mustExclude: ["package/src/", "node_modules/"],
    mustExcludeExactSuffixes: ["/.env", "/.env.local"],
  },
];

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

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    cwd: options.cwd ?? repoRoot,
    env: { ...process.env, HUSKY: "0", ...(options.env ?? {}) },
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed (${result.status}):\n${result.stdout}\n${result.stderr}`,
    );
  }
  return result;
}

function listTarball(tarballPath) {
  const result = spawnSync("tar", ["-tzf", tarballPath], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`tar -tzf failed for ${tarballPath}:\n${result.stderr}`);
  }
  return result.stdout.split("\n").filter(Boolean);
}

function readPackageJsonFromTarball(tarballPath) {
  const result = spawnSync("tar", ["-xOf", tarballPath, "package/package.json"], {
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(`Failed to read package.json from ${tarballPath}:\n${result.stderr}`);
  }
  return JSON.parse(result.stdout);
}

const outsideRoot = mkdtempSync(path.join(tmpdir(), "nf-release-pack-"));
const packDir = path.join(outsideRoot, "pack");
const installDir = path.join(outsideRoot, "install");

try {
  check("publishable packages are not private", () => {
    for (const pkg of PUBLISHABLE) {
      const json = JSON.parse(readFileSync(path.join(repoRoot, pkg.dir, "package.json"), "utf8"));
      assert.notEqual(json.private, true, `${pkg.name} must not be private`);
      assert.equal(json.publishConfig?.access, "public");
      assert.equal(json.publishConfig?.provenance, true);
      assert.ok(existsSync(path.join(repoRoot, pkg.dir, "LICENSE")));
    }
  });

  check("internal packages remain private", () => {
    const shared = JSON.parse(
      readFileSync(path.join(repoRoot, "packages/shared-config/package.json"), "utf8"),
    );
    const root = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"));
    assert.equal(shared.private, true);
    assert.equal(root.private, true);
  });

  check("build publishable packages", () => {
    run("pnpm", ["--filter", "@next-foundation/generator-core", "run", "build"]);
    run("pnpm", ["--filter", "create-next-foundation", "run", "build"]);
    run("pnpm", ["--filter", "next-foundation-cli", "run", "build"]);
  });

  check("pnpm pack outside monorepo destination", () => {
    mkdirSync(packDir, { recursive: true });
    for (const pkg of PUBLISHABLE) {
      run("pnpm", ["pack", "--pack-destination", packDir], {
        cwd: path.join(repoRoot, pkg.dir),
      });
    }
    const names = readdirSync(packDir);
    assert.equal(names.length, 3, `expected 3 tarballs, got ${names.join(", ")}`);
  });

  for (const pkg of PUBLISHABLE) {
    check(`tarball hygiene: ${pkg.name}`, () => {
      const tarball = readdirSync(packDir)
        .map((name) => path.join(packDir, name))
        .find((file) => pkg.tarballMatch.test(path.basename(file)));
      assert.ok(tarball, `missing tarball for ${pkg.name}`);
      const entries = listTarball(tarball);
      for (const required of pkg.mustInclude) {
        assert.ok(
          entries.some((entry) => entry === required || entry.startsWith(required)),
          `missing ${required}`,
        );
      }
      for (const banned of pkg.mustExclude) {
        assert.ok(!entries.some((entry) => entry.includes(banned)), `leaked ${banned}`);
      }
      for (const suffix of pkg.mustExcludeExactSuffixes ?? []) {
        assert.ok(
          !entries.some((entry) => entry === suffix.slice(1) || entry.endsWith(suffix)),
          `leaked secret file ending with ${suffix}`,
        );
      }
      const packedPkg = readPackageJsonFromTarball(tarball);
      assert.notEqual(packedPkg.private, true);
      const deps = { ...packedPkg.dependencies, ...packedPkg.devDependencies };
      for (const [dep, version] of Object.entries(deps ?? {})) {
        assert.ok(
          typeof version === "string" && !version.startsWith("workspace:"),
          `${pkg.name} still has workspace dep ${dep}@${version}`,
        );
        assert.ok(
          !String(version).includes("file:"),
          `${pkg.name} has file: dep ${dep}@${version}`,
        );
      }
      if (pkg.name !== "@next-foundation/generator-core") {
        assert.equal(
          packedPkg.dependencies?.["@next-foundation/generator-core"],
          packedPkg.version,
          "CLI must pin generator-core to the same version after pack rewrite",
        );
      }
    });
  }

  check("install packed CLIs outside monorepo and run --help", () => {
    mkdirSync(installDir, { recursive: true });
    writeFileSync(
      path.join(installDir, "package.json"),
      JSON.stringify({ name: "nf-pack-consumer", private: true }, null, 2),
    );
    const tarballs = readdirSync(packDir).map((name) => path.join(packDir, name));
    run("npm", ["install", "--ignore-scripts", ...tarballs], { cwd: installDir });
    const createBin = path.join(installDir, "node_modules", ".bin", "create-next-foundation");
    const cliBin = path.join(installDir, "node_modules", ".bin", "next-foundation-cli");
    assert.ok(existsSync(createBin));
    assert.ok(existsSync(cliBin));
    const createHelp = run(createBin, ["--help"], { cwd: installDir });
    assert.match(createHelp.stdout, /Usage: create-next-foundation/);
    const cliHelp = run(cliBin, ["--help"], { cwd: installDir });
    assert.match(cliHelp.stdout, /Usage: next-foundation-cli/);
  });

  check("pnpm publish --dry-run for publishable packages", () => {
    for (const pkg of PUBLISHABLE) {
      const result = run(
        "pnpm",
        ["publish", "--dry-run", "--no-git-checks", "--access", "public"],
        { cwd: path.join(repoRoot, pkg.dir) },
      );
      const combined = `${result.stdout}\n${result.stderr}`;
      assert.match(combined, /dry.?run|publish|contents/i);
      assert.doesNotMatch(combined, /workspace:\*/);
    }
  });

  check("changeset status reports pending release", () => {
    run("pnpm", ["exec", "changeset", "status"]);
  });
} finally {
  rmSync(outsideRoot, { recursive: true, force: true });
}

if (failures > 0) {
  process.stderr.write(`\n${failures} release packaging check(s) failed.\n`);
  process.exit(1);
}

process.stdout.write("\nAll release packaging checks passed (no packages published).\n");
