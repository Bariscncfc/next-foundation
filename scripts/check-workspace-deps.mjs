#!/usr/bin/env node
// Validates the dependency direction between workspace packages (ADR-0008) and that the canonical
// template stays standalone. ESLint enforces the same direction for import statements; this script
// covers package.json manifests, which static import analysis cannot see.
//
//   create-next-foundation, next-foundation-cli  ->  generator-core  ->  config
//   generator-core                               ->  config (dev only)
//   config                                       ->  (no workspace package)
//
// Usage: node scripts/check-workspace-deps.mjs

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dependencyFields = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];

/** Workspace packages each package may depend on. Packages not listed here must be added deliberately. */
export const allowedWorkspaceDependencies = {
  "create-next-foundation": ["@next-foundation/generator-core", "@next-foundation/config"],
  "next-foundation-cli": ["@next-foundation/generator-core", "@next-foundation/config"],
  "@next-foundation/generator-core": ["@next-foundation/config"],
  "@next-foundation/config": [],
};

/** Packages the template must never reference: it is copied into standalone applications. */
const templateForbiddenNames = new Set([
  "create-next-foundation",
  "next-foundation-cli",
  ...Object.keys(allowedWorkspaceDependencies).filter((name) =>
    name.startsWith("@next-foundation/"),
  ),
  "@next-foundation/playground",
]);
const templateForbiddenSpecifier = /^(workspace|link|file|portal):/;

function declaredDependencies(manifest) {
  const entries = [];
  for (const field of dependencyFields) {
    for (const [name, specifier] of Object.entries(manifest[field] ?? {})) {
      entries.push({ field, name, specifier: String(specifier) });
    }
  }
  return entries;
}

function findCycle(graph) {
  const state = new Map();
  const stack = [];
  const visit = (node) => {
    state.set(node, "visiting");
    stack.push(node);
    for (const next of graph.get(node) ?? []) {
      if (state.get(next) === "visiting") return [...stack.slice(stack.indexOf(next)), next];
      if (!state.has(next)) {
        const cycle = visit(next);
        if (cycle) return cycle;
      }
    }
    stack.pop();
    state.set(node, "done");
    return undefined;
  };
  for (const node of graph.keys()) {
    if (!state.has(node)) {
      const cycle = visit(node);
      if (cycle) return cycle;
    }
  }
  return undefined;
}

/**
 * @param {{ packages: Array<{ name: string } & Record<string, unknown>>, template?: Record<string, unknown> }} workspace
 * @returns {string[]} Human-readable violations (empty when the workspace is valid).
 */
export function findViolations({ packages, template }) {
  const violations = [];
  const workspaceNames = new Set(packages.map((manifest) => manifest.name));
  const graph = new Map();

  for (const manifest of packages) {
    const allowed = allowedWorkspaceDependencies[manifest.name];
    if (allowed === undefined) {
      violations.push(
        `${manifest.name}: no dependency policy. Add it to allowedWorkspaceDependencies in scripts/check-workspace-deps.mjs.`,
      );
    }

    const internal = [];
    for (const { field, name, specifier } of declaredDependencies(manifest)) {
      if (!workspaceNames.has(name)) continue;
      internal.push(name);
      if (allowed !== undefined && !allowed.includes(name)) {
        violations.push(
          `${manifest.name}: ${field} -> ${name} is not allowed (allowed: ${allowed.join(", ") || "none"}).`,
        );
      }
      if (name === "@next-foundation/config" && field === "dependencies") {
        violations.push(
          `${manifest.name}: @next-foundation/config is build-time configuration and belongs in devDependencies.`,
        );
      }
      if (!specifier.startsWith("workspace:")) {
        violations.push(
          `${manifest.name}: ${field} -> ${name} must use the workspace: protocol (found "${specifier}").`,
        );
      }
    }
    graph.set(manifest.name, internal);
  }

  const cycle = findCycle(graph);
  if (cycle) violations.push(`Circular workspace dependency: ${cycle.join(" -> ")}.`);

  if (template) {
    for (const { field, name, specifier } of declaredDependencies(template)) {
      if (templateForbiddenNames.has(name) || workspaceNames.has(name)) {
        violations.push(
          `templates/base: ${field} -> ${name} is a workspace package; the template must stay standalone.`,
        );
      }
      if (templateForbiddenSpecifier.test(specifier)) {
        violations.push(
          `templates/base: ${field} -> ${name} uses "${specifier}"; only published versions are allowed.`,
        );
      }
    }
  }

  return violations;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

export function readWorkspace(repoRoot) {
  const packagesDir = path.join(repoRoot, "packages");
  const packages = readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(packagesDir, entry.name, "package.json"))
    .filter((file) => existsSync(file))
    .map(readJson);
  const templatePath = path.join(repoRoot, "templates", "base", "package.json");
  return { packages, template: existsSync(templatePath) ? readJson(templatePath) : undefined };
}

function main() {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const workspace = readWorkspace(repoRoot);
  const violations = findViolations(workspace);

  if (violations.length > 0) {
    process.stderr.write(
      `Workspace dependency violations:\n${violations.map((v) => `  - ${v}`).join("\n")}\n`,
    );
    return 1;
  }

  process.stdout.write(
    `Workspace dependency direction OK (${workspace.packages.length} packages, template standalone).\n`,
  );
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
