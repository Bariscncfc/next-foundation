import { resolveBundledAssetRoots } from "@next-foundation/generator-core";

import { CliError, EXIT } from "./exit-codes.js";
import type { AssetRoots } from "./types.js";

/**
 * Resolve bundled template/module/profile roots from `@next-foundation/generator-core`
 * (independent of the monorepo checkout and of `process.cwd()`).
 */
export function resolveAssetRoots(fromUrl: string | URL = import.meta.url): AssetRoots {
  try {
    // Prefer generator-core's own import.meta so resolution stays package-local even when
    // create-next-foundation is installed from a tarball outside the monorepo.
    void fromUrl;
    const roots = resolveBundledAssetRoots();
    return {
      packageRoot: roots.packageRoot,
      modulesRoot: roots.modulesRoot,
      profilesRoot: roots.profilesRoot,
      baseRoot: roots.baseRoot,
    };
  } catch (error) {
    throw new CliError(
      error instanceof Error ? error.message : String(error),
      EXIT.INTERNAL,
      error,
    );
  }
}
