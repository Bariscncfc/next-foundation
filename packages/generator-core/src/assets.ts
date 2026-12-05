import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type BundledAssetRoots = {
  /** Absolute path to the `@next-foundation/generator-core` package root. */
  packageRoot: string;
  modulesRoot: string;
  profilesRoot: string;
  baseRoot: string;
};

/**
 * Resolve bundled template/module/profile roots relative to this package, independent of
 * `process.cwd()` and of whether the monorepo checkout is present (ADR-0009).
 */
export function resolveBundledAssetRoots(
  fromUrl: string | URL = import.meta.url,
): BundledAssetRoots {
  const packageRoot = findGeneratorCorePackageRoot(fromUrl);
  const modulesRoot = path.join(packageRoot, "assets", "modules");
  const profilesRoot = path.join(packageRoot, "assets", "profiles");
  const baseRoot = path.join(packageRoot, "assets", "templates", "base");

  if (
    !existsSync(path.join(modulesRoot, "ui", "module.json")) ||
    !existsSync(path.join(profilesRoot, "minimal.json")) ||
    !existsSync(path.join(baseRoot, "package.json"))
  ) {
    throw new Error(
      "Bundled Next Foundation assets are missing from @next-foundation/generator-core. Run `pnpm --filter @next-foundation/generator-core run build` (or `prepack`) to sync templates/modules/profiles into packages/generator-core/assets.",
    );
  }

  return { packageRoot, modulesRoot, profilesRoot, baseRoot };
}

function findGeneratorCorePackageRoot(fromUrl: string | URL): string {
  let current = path.dirname(fileURLToPath(fromUrl));
  for (;;) {
    const manifestPath = path.join(current, "package.json");
    if (existsSync(manifestPath)) {
      try {
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { name?: string };
        if (manifest.name === "@next-foundation/generator-core") {
          return current;
        }
      } catch {
        // continue walking
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(
    "Could not locate @next-foundation/generator-core package root from import.meta.url.",
  );
}
