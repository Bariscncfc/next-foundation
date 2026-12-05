import { resolveBundledAssetRoots } from "@next-foundation/generator-core";

import { CliError, EXIT } from "./exit-codes.js";

export type AssetRoots = {
  packageRoot: string;
  modulesRoot: string;
  profilesRoot: string;
  baseRoot: string;
};

/**
 * Resolve bundled template/module/profile roots from `@next-foundation/generator-core`
 * (independent of the monorepo checkout and of `process.cwd()`).
 */
export function resolveAssetRoots(): AssetRoots {
  try {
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
