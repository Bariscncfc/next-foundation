#!/usr/bin/env node
// Materializes apps/playground from the canonical templates/base template, then adds the
// playground-only files from playground-overlay/ (for example the design system showcase).
// Overlay files may only add new paths: replacing a template file is an error, so templates/base
// stays the single source of truth for everything generated applications receive.
//
// Usage: node scripts/materialize-playground.mjs [--force]
//
// The playground is generated output (ignored by Git). A manifest of content
// hashes is written next to the generated files; later runs refuse to touch the
// playground when generated files were edited or unexpected files were added,
// unless --force is passed. Dependency-free on purpose: it runs before
// `pnpm install`.

import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = path.join(repoRoot, "templates", "base");
const overlayDir = path.join(repoRoot, "playground-overlay");
const playgroundDir = path.join(repoRoot, "apps", "playground");
const manifestName = ".materialized.json";
const playgroundPackageName = "@next-foundation/playground";

const excludedDirectories = new Set([
  "node_modules",
  ".next",
  "out",
  "build",
  "coverage",
  ".turbo",
  ".vercel",
]);
const excludedFiles = new Set([
  manifestName,
  "next-env.d.ts",
  // Written by `next dev` (Next.js `agentRules`) when it detects an AI coding agent.
  "AGENTS.md",
  ".DS_Store",
  // The playground is a package of this workspace; a nested workspace file would make pnpm treat it
  // as a separate root. The root pnpm-workspace.yaml carries the same `allowBuilds` entries.
  "pnpm-workspace.yaml",
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
]);

function isExcluded(name, isDirectory) {
  if (isDirectory) return excludedDirectories.has(name);
  if (name === ".env.example") return false;
  return (
    excludedFiles.has(name) ||
    name === ".env" ||
    name.startsWith(".env.") ||
    name.endsWith(".tsbuildinfo") ||
    name.endsWith(".log") ||
    name.endsWith(".pem")
  );
}

function compareNames(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Returns sorted POSIX-style relative paths of non-excluded entries under `root`. */
function listFiles(root, { allowSymlinks }) {
  const files = [];
  const walk = (relativeDir) => {
    const entries = readdirSync(path.join(root, relativeDir), { withFileTypes: true });
    entries.sort((a, b) => compareNames(a.name, b.name));
    for (const entry of entries) {
      const relativePath = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) {
        if (!allowSymlinks)
          throw new Error(`Refusing to copy symbolic link from template: ${relativePath}`);
        files.push(relativePath);
      } else if (entry.isDirectory()) {
        if (!isExcluded(entry.name, true)) walk(relativePath);
      } else if (entry.isFile()) {
        if (!isExcluded(entry.name, false)) files.push(relativePath);
      } else {
        throw new Error(`Unsupported file type: ${relativePath}`);
      }
    }
  };
  walk("");
  return files;
}

/** Resolves a relative path inside the playground, rejecting anything that escapes it. */
function resolveInPlayground(relativePath) {
  const target = path.resolve(playgroundDir, ...relativePath.split("/"));
  const relative = path.relative(playgroundDir, target);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Refusing to operate outside apps/playground: ${relativePath}`);
  }
  return target;
}

function hash(content) {
  return createHash("sha256").update(content).digest("hex");
}

function renderFile(relativePath, sourceDir = templateDir) {
  const content = readFileSync(path.join(sourceDir, ...relativePath.split("/")));
  if (sourceDir !== templateDir || relativePath !== "package.json") return content;

  const manifest = JSON.parse(content.toString("utf8"));
  manifest.name = playgroundPackageName;
  manifest.private = true;
  if (manifest.scripts?.["check:performance"]) {
    manifest.scripts["check:performance"] += " --budgets performance-budgets.playground.json";
  }
  return Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
}

function readManifest() {
  const manifestPath = path.join(playgroundDir, manifestName);
  if (!existsSync(manifestPath)) return undefined;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (typeof manifest !== "object" || manifest === null || typeof manifest.files !== "object") {
    throw new Error(`Malformed ${manifestName}; re-run with --force to regenerate the playground.`);
  }
  return manifest.files;
}

function removeEmptyDirectories(relativeDir) {
  const absoluteDir = relativeDir ? resolveInPlayground(relativeDir) : playgroundDir;
  for (const entry of readdirSync(absoluteDir, { withFileTypes: true })) {
    if (entry.isDirectory() && !isExcluded(entry.name, true)) {
      removeEmptyDirectories(relativeDir ? `${relativeDir}/${entry.name}` : entry.name);
    }
  }
  if (relativeDir && readdirSync(absoluteDir).length === 0)
    rmSync(absoluteDir, { recursive: true });
}

function formatList(paths) {
  const shown = paths.slice(0, 20).map((p) => `  - apps/playground/${p}`);
  if (paths.length > shown.length) shown.push(`  - ... and ${paths.length - shown.length} more`);
  return shown.join("\n");
}

function main(args) {
  const force = args.includes("--force");
  const unknown = args.filter((arg) => arg !== "--force" && arg !== "--");
  if (unknown.length > 0) {
    process.stderr.write(
      `Unknown argument(s): ${unknown.join(" ")}\nUsage: node scripts/materialize-playground.mjs [--force]\n`,
    );
    return 2;
  }

  if (!existsSync(path.join(templateDir, "package.json"))) {
    throw new Error("templates/base/package.json not found; run from a complete checkout.");
  }

  if (existsSync(playgroundDir) && !lstatSync(playgroundDir).isDirectory()) {
    throw new Error("apps/playground exists but is not a directory.");
  }

  const desired = new Map(
    listFiles(templateDir, { allowSymlinks: false }).map((p) => [p, renderFile(p)]),
  );
  const overlayFiles = existsSync(overlayDir)
    ? listFiles(overlayDir, { allowSymlinks: false })
    : [];
  const collisions = overlayFiles.filter((relativePath) => desired.has(relativePath));
  if (collisions.length > 0) {
    throw new Error(
      `playground-overlay must only add files; these paths also exist in templates/base:\n` +
        collisions.map((p) => `  - ${p}`).join("\n"),
    );
  }
  for (const relativePath of overlayFiles) {
    desired.set(relativePath, renderFile(relativePath, overlayDir));
  }
  const existing = existsSync(playgroundDir)
    ? listFiles(playgroundDir, { allowSymlinks: true })
    : [];
  const previous = existsSync(playgroundDir) ? readManifest() : undefined;

  for (const relativePath of [...desired.keys(), ...Object.keys(previous ?? {})]) {
    resolveInPlayground(relativePath);
  }

  const modified = [];
  const unexpected = [];
  for (const relativePath of existing) {
    const recordedHash = previous?.[relativePath];
    if (recordedHash === undefined) {
      unexpected.push(relativePath);
      continue;
    }
    const absolutePath = resolveInPlayground(relativePath);
    if (
      lstatSync(absolutePath).isSymbolicLink() ||
      hash(readFileSync(absolutePath)) !== recordedHash
    ) {
      modified.push(relativePath);
    }
  }

  if ((modified.length > 0 || unexpected.length > 0) && !force) {
    const sections = [];
    if (previous === undefined) {
      sections.push("apps/playground contains files that were not created by this script:");
    }
    if (modified.length > 0) sections.push(`Modified generated files:\n${formatList(modified)}`);
    if (unexpected.length > 0) sections.push(`Unexpected files:\n${formatList(unexpected)}`);
    sections.push(
      "The playground is generated from templates/base; make lasting changes there.\n" +
        "Re-run with --force to discard these changes.",
    );
    process.stderr.write(`${sections.join("\n\n")}\n`);
    return 1;
  }

  const stats = { created: 0, updated: 0, removed: 0, unchanged: 0 };

  const stale = new Set([...Object.keys(previous ?? {}), ...(force ? unexpected : [])]);
  for (const relativePath of desired.keys()) stale.delete(relativePath);
  for (const relativePath of [...stale].sort(compareNames)) {
    const absolutePath = resolveInPlayground(relativePath);
    if (lstatSync(absolutePath, { throwIfNoEntry: false })) {
      rmSync(absolutePath, { force: true });
      stats.removed += 1;
    }
  }

  const manifestFiles = {};
  for (const [relativePath, content] of desired) {
    const absolutePath = resolveInPlayground(relativePath);
    const current = lstatSync(absolutePath, { throwIfNoEntry: false });
    if (current?.isSymbolicLink()) rmSync(absolutePath, { force: true });

    if (current?.isFile() && readFileSync(absolutePath).equals(content)) {
      stats.unchanged += 1;
    } else {
      mkdirSync(path.dirname(absolutePath), { recursive: true });
      writeFileSync(absolutePath, content);
      stats[current ? "updated" : "created"] += 1;
    }
    manifestFiles[relativePath] = hash(content);
  }

  removeEmptyDirectories("");
  writeFileSync(
    path.join(playgroundDir, manifestName),
    `${JSON.stringify(
      { source: "templates/base", overlay: "playground-overlay", files: manifestFiles },
      null,
      2,
    )}\n`,
  );

  process.stdout.write(
    `apps/playground materialized from templates/base` +
      ` (+ ${overlayFiles.length} playground-overlay file(s)): ` +
      `${stats.created} created, ${stats.updated} updated, ${stats.removed} removed, ${stats.unchanged} unchanged.\n`,
  );
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(
    `materialize-playground: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
