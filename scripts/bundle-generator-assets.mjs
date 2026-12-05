#!/usr/bin/env node
/**
 * Copy versioned template/module/profile assets into `@next-foundation/generator-core`
 * for offline packaging (ADR-0009). Renames `.gitignore` → `_gitignore` so `npm pack`
 * does not strip template ignore files.
 *
 * Usage: node scripts/bundle-generator-assets.mjs
 */

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outRoot = path.join(repoRoot, "packages/generator-core/assets");

const SOURCES = [
  { from: path.join(repoRoot, "templates/base"), to: path.join(outRoot, "templates/base") },
  { from: path.join(repoRoot, "modules"), to: path.join(outRoot, "modules") },
  { from: path.join(repoRoot, "profiles"), to: path.join(outRoot, "profiles") },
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

rmSync(outRoot, { recursive: true, force: true });
mkdirSync(outRoot, { recursive: true });

for (const { from, to } of SOURCES) {
  assertSource(from);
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
  path.join(outRoot, "templates/base/package.json"),
  path.join(outRoot, "modules/ui/module.json"),
  path.join(outRoot, "profiles/minimal.json"),
  path.join(outRoot, "templates/base/_gitignore"),
];
for (const file of required) {
  if (!existsSync(file)) {
    throw new Error(`Asset bundle incomplete: missing ${file}`);
  }
}

process.stdout.write(`Bundled generator assets → ${path.relative(repoRoot, outRoot)}\n`);
