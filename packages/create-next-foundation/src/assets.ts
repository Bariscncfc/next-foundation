import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CliError, EXIT } from "./exit-codes.js";
import type { AssetRoots } from "./types.js";

/**
 * Locate monorepo asset directories (`modules/`, `profiles/`, `templates/base`).
 * P20 will replace this with bundled versioned assets inside the published package.
 */
export function resolveAssetRoots(fromUrl: string | URL = import.meta.url): AssetRoots {
  const start = path.dirname(fileURLToPath(fromUrl));
  let current = start;

  for (;;) {
    const modulesRoot = path.join(current, "modules");
    const profilesRoot = path.join(current, "profiles");
    const baseRoot = path.join(current, "templates", "base");
    if (
      existsSync(path.join(modulesRoot, "ui", "module.json")) &&
      existsSync(path.join(profilesRoot, "minimal.json")) &&
      existsSync(path.join(baseRoot, "package.json"))
    ) {
      return {
        repoRoot: current,
        modulesRoot,
        profilesRoot,
        baseRoot,
      };
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }

  throw new CliError(
    "Could not locate Next Foundation asset catalogs (modules/, profiles/, templates/base). Run the CLI from the monorepo until P20 bundles versioned assets.",
    EXIT.INTERNAL,
  );
}
