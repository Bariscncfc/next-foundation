import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { parseProfileManifest, type ProfileId, type ProfileManifest } from "./profile.js";

export const PROFILE_IDS = [
  "minimal",
  "enterprise",
  "saas",
  "public-web",
] as const satisfies readonly ProfileId[];

export type LoadedProfileCatalog = {
  /** Absolute path to the profiles root directory. */
  rootDir: string;
  /** Manifests keyed by profile id. */
  manifests: Map<ProfileId, ProfileManifest>;
};

/**
 * Load and validate every `*.json` profile under `profilesRoot`.
 * Requires exactly the four shipped profile ids and rejects unknown files.
 */
export function loadProfileCatalog(profilesRoot: string): LoadedProfileCatalog {
  const rootDir = path.resolve(profilesRoot);
  const entries = readdirSync(rootDir, { withFileTypes: true });
  const manifests = new Map<ProfileId, ProfileManifest>();

  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  for (const fileName of files) {
    const profilePath = path.join(rootDir, fileName);
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(profilePath, "utf8")) as unknown;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to read profile manifest at ${profilePath}: ${reason}`);
    }
    const manifest = parseProfileManifest(raw);
    const expectedFile = `${manifest.id}.json`;
    if (fileName !== expectedFile) {
      throw new Error(
        `Profile file "${fileName}" declares id "${manifest.id}" (expected "${expectedFile}")`,
      );
    }
    if (manifests.has(manifest.id)) {
      throw new Error(`Duplicate profile id "${manifest.id}"`);
    }
    manifests.set(manifest.id, manifest);
  }

  for (const id of PROFILE_IDS) {
    if (!manifests.has(id)) {
      throw new Error(`Missing required profile "${id}" in ${rootDir}`);
    }
  }
  if (manifests.size !== PROFILE_IDS.length) {
    const unexpected = [...manifests.keys()].filter(
      (id) => !(PROFILE_IDS as readonly string[]).includes(id),
    );
    throw new Error(`Unexpected profiles in ${rootDir}: ${unexpected.join(", ")}`);
  }

  return { rootDir, manifests };
}

/**
 * Ensure every included/recommended module id exists in the module catalog and is selectable.
 */
export function assertProfileModuleReferences(
  profiles: LoadedProfileCatalog,
  moduleIds: ReadonlySet<string> | ReadonlyMap<string, unknown>,
): void {
  const known = moduleIds instanceof Set ? moduleIds : new Set(moduleIds.keys());
  for (const profile of profiles.manifests.values()) {
    for (const id of [...profile.modules, ...profile.recommended]) {
      if (!known.has(id)) {
        throw new Error(`Profile "${profile.id}" references unknown module "${id}"`);
      }
    }
  }
}
