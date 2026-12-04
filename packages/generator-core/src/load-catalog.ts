import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { type ModuleManifest, parseModuleManifest } from "./manifest.js";

export type LoadedModuleCatalog = {
  /** Absolute path to the modules root directory. */
  rootDir: string;
  /** Manifests keyed by module id. */
  manifests: Map<string, ModuleManifest>;
  /** Absolute directory for each module (`modules/<id>`). */
  moduleDirs: Map<string, string>;
};

/**
 * Load and validate the module.json in each directory under `modulesRoot`.
 * Fails if a directory is missing `module.json`, if an id mismatches the folder
 * name, or if any manifest fails schema validation.
 */
export function loadModuleCatalog(modulesRoot: string): LoadedModuleCatalog {
  const rootDir = path.resolve(modulesRoot);
  const entries = readdirSync(rootDir, { withFileTypes: true });
  const manifests = new Map<string, ModuleManifest>();
  const moduleDirs = new Map<string, string>();

  const directories = entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  for (const dirName of directories) {
    const moduleDir = path.join(rootDir, dirName);
    const manifestPath = path.join(moduleDir, "module.json");
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(manifestPath, "utf8")) as unknown;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to read module manifest at ${manifestPath}: ${reason}`);
    }
    const manifest = parseModuleManifest(raw);
    if (manifest.id !== dirName) {
      throw new Error(
        `Module directory "${dirName}" declares id "${manifest.id}" (ids must match folder names)`,
      );
    }
    if (manifests.has(manifest.id)) {
      throw new Error(`Duplicate module id "${manifest.id}"`);
    }
    manifests.set(manifest.id, manifest);
    moduleDirs.set(manifest.id, moduleDir);
  }

  return { rootDir, manifests, moduleDirs };
}

/** Validate that every `requires` / `conflicts` / `enhances` edge points at a known module. */
export function assertCatalogReferences(catalog: LoadedModuleCatalog): void {
  for (const manifest of catalog.manifests.values()) {
    for (const edge of [
      ...manifest.requires,
      ...manifest.conflicts,
      ...(manifest.enhances ?? []),
    ]) {
      if (!catalog.manifests.has(edge)) {
        throw new Error(`Module "${manifest.id}" references unknown module "${edge}"`);
      }
    }
  }
}
