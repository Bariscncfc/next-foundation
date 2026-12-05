#!/usr/bin/env node
/**
 * Copy versioned template/module/profile assets into `@next-foundation/generator-core`
 * for offline packaging (ADR-0009). Renames `.gitignore` → `_gitignore` so `npm pack`
 * does not strip template ignore files.
 *
 * Builds into a staging directory first, then swaps into `assets/` so concurrent
 * readers (parallel quality-fixture suites) never observe a half-deleted tree.
 *
 * Usage: node scripts/bundle-generator-assets.mjs
 */

import { randomBytes } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageRoot = path.join(repoRoot, "packages/generator-core");
const outRoot = path.join(packageRoot, "assets");
const token = `${process.pid}-${randomBytes(4).toString("hex")}`;
const stagingRoot = path.join(packageRoot, `.assets-staging-${token}`);
const backupRoot = path.join(packageRoot, `.assets-backup-${token}`);

const SOURCES = [
  { from: path.join(repoRoot, "templates/base"), relativeTo: "templates/base" },
  { from: path.join(repoRoot, "modules"), relativeTo: "modules" },
  { from: path.join(repoRoot, "profiles"), relativeTo: "profiles" },
  { from: path.join(repoRoot, "generators"), relativeTo: "generators" },
];

const COPY_EXCLUDED = new Set([
  "node_modules",
  ".next",
  "out",
  "build",
  "coverage",
  ".turbo",
  ".vercel",
  ".DS_Store",
  ".vscode",
  ".idea",
  "next-env.d.ts",
  "AGENTS.md",
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
]);

function assertSource(source) {
  if (!existsSync(source)) {
    throw new Error(`Missing asset source: ${source}`);
  }
}

function shouldCopy(sourceRoot, absoluteSource) {
  const name = path.basename(absoluteSource);
  if (COPY_EXCLUDED.has(name)) return false;
  const relative = path.relative(sourceRoot, absoluteSource).split(path.sep).join("/");
  if (relative === ".husky/_") return false;
  if (name !== ".env.example" && /^\.env(?:\.|$)/.test(name)) return false;
  if (/\.(tsbuildinfo|log|pem)$/.test(name)) return false;
  if (lstatSync(absoluteSource).isSymbolicLink()) {
    throw new Error(`Refusing to bundle symlink: ${absoluteSource}`);
  }
  return true;
}

function renameGitignoreFiles(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      renameGitignoreFiles(absolute);
      continue;
    }
    if (entry.isFile() && entry.name === ".gitignore") {
      renameSync(absolute, path.join(directory, "_gitignore"));
    }
  }
}

function cleanup(directory) {
  rmSync(directory, { recursive: true, force: true });
}

try {
  cleanup(stagingRoot);
  mkdirSync(stagingRoot, { recursive: true });

  for (const { from, relativeTo } of SOURCES) {
    assertSource(from);
    const to = path.join(stagingRoot, relativeTo);
    mkdirSync(path.dirname(to), { recursive: true });
    cpSync(from, to, {
      recursive: true,
      filter(source) {
        return shouldCopy(from, source);
      },
    });
    renameGitignoreFiles(to);
  }

  const required = [
    path.join(stagingRoot, "templates/base/package.json"),
    path.join(stagingRoot, "modules/ui/module.json"),
    path.join(stagingRoot, "profiles/minimal.json"),
    path.join(stagingRoot, "templates/base/_gitignore"),
  ];
  for (const file of required) {
    if (!existsSync(file)) {
      throw new Error(`Asset bundle incomplete: missing ${file}`);
    }
  }

  // Swap staging into place. Brief gap is unavoidable without a symlink indirection;
  // pack tests also use --ignore-scripts so concurrent suites do not rebuild mid-run.
  cleanup(backupRoot);
  if (existsSync(outRoot)) {
    renameSync(outRoot, backupRoot);
  }
  renameSync(stagingRoot, outRoot);
  cleanup(backupRoot);
} catch (error) {
  cleanup(stagingRoot);
  if (existsSync(backupRoot) && !existsSync(outRoot)) {
    try {
      renameSync(backupRoot, outRoot);
    } catch {
      // Prefer surfacing the original failure.
    }
  } else {
    cleanup(backupRoot);
  }
  throw error;
}

process.stdout.write(`Bundled generator assets → ${path.relative(repoRoot, outRoot)}\n`);
