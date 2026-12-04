#!/usr/bin/env node
// Repository tooling only: no composer or generator imports are shipped in generated apps.
import {
  cpSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
} from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const root = path.resolve(import.meta.dirname, "..");
const base = path.join(root, "templates/base");
const integration = path.join(root, "templates/integrations/full");
const excluded = new Set([
  "node_modules",
  ".next",
  "out",
  "build",
  "coverage",
  ".turbo",
  ".vercel",
  ".DS_Store",
  "next-env.d.ts",
  "AGENTS.md",
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
]);

function copyLayer(from, out, omit = []) {
  cpSync(from, out, {
    recursive: true,
    filter(source) {
      const name = path.basename(source);
      const relative = path.relative(from, source).split(path.sep).join("/");
      if (
        excluded.has(name) ||
        relative === ".husky/_" ||
        omit.includes(relative) ||
        (name !== ".env.example" && /^\.env(?:\.|$)/.test(name)) ||
        /\.(tsbuildinfo|log|pem)$/.test(name)
      )
        return false;
      if (lstatSync(source).isSymbolicLink())
        throw new Error(`Unexpected template symlink: ${source}`);
      return true;
    },
  });
}

async function stage(out, profile) {
  // The full app's home is [locale]/page.tsx; "/" negotiates a locale in the proxy.
  copyLayer(base, out, profile === "full" ? ["src/app/page.tsx"] : []);
  if (profile === "minimal") return;
  const { loadModuleCatalog, assertCatalogReferences, stageModuleFiles } =
    await import("../packages/generator-core/dist/index.js");
  const catalog = loadModuleCatalog(path.join(root, "modules"));
  assertCatalogReferences(catalog);
  stageModuleFiles({ targetRoot: out, catalog, requested: [...catalog.manifests.keys()] });
  copyLayer(integration, out);
}

/** Publish only a complete composition; a failed module or overlay leaves the destination alone. */
export async function composeTemplate(out, profile = "full") {
  if (profile !== "minimal" && profile !== "full") throw new Error(`Unknown profile: ${profile}`);
  const existing = lstatSync(out, { throwIfNoEntry: false });
  if (existing && (!existing.isDirectory() || readdirSync(out).length)) {
    throw new Error(`Composition requires an empty output directory: ${out}`);
  }
  const parent = path.dirname(path.resolve(out));
  mkdirSync(parent, { recursive: true });
  const staging = mkdtempSync(path.join(parent, ".nf-compose-"));
  try {
    await stage(staging, profile);
    // Windows cannot rename over an existing directory. rmdir never removes a nonempty one.
    if (existing) rmdirSync(out);
    renameSync(staging, out);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { minimal: { type: "boolean" }, profile: { type: "string" }, out: { type: "string" } },
  });
  if (!values.out || (values.minimal && values.profile)) {
    throw new Error(
      "Usage: node scripts/compose-template.mjs [--minimal | --profile full] --out <empty-directory>",
    );
  }
  await composeTemplate(path.resolve(values.out), values.minimal ? "minimal" : values.profile);
}
