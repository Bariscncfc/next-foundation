import { cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { LoadedModuleCatalog } from "./load-catalog.js";
import type { ModuleManifest } from "./manifest.js";
import { resolveModules } from "./resolve.js";

export type StageModulesOptions = {
  /** Absolute path to the destination project root (already seeded with the base template). */
  targetRoot: string;
  catalog: LoadedModuleCatalog;
  /** Module ids to install (transitive requires are expanded). */
  requested: readonly string[];
  /**
   * When true, skip files whose `condition` is set and not satisfied by the
   * selected set. Conditions use the form `has:<moduleId>`.
   */
  respectConditions?: boolean;
};

export type StagedFile = {
  moduleId: string;
  source: string;
  target: string;
};

function conditionSatisfied(condition: string | undefined, selected: Set<string>): boolean {
  if (condition === undefined) return true;
  const match = /^has:([a-z][a-z0-9]*(?:-[a-z0-9]+)*)$/.exec(condition);
  const moduleId = match?.[1];
  if (moduleId === undefined) {
    throw new Error(`Unsupported file condition "${condition}" (expected has:<moduleId>)`);
  }
  return selected.has(moduleId);
}

function assertSafeTarget(targetRoot: string, relativeTarget: string): string {
  if (relativeTarget.includes("\0") || path.isAbsolute(relativeTarget)) {
    throw new Error(`Refusing unsafe module target path: ${relativeTarget}`);
  }
  const resolvedRoot = path.resolve(targetRoot);
  const resolved = path.resolve(targetRoot, relativeTarget);
  const relative = path.relative(resolvedRoot, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Module target escapes project root: ${relativeTarget}`);
  }
  return resolved;
}

/**
 * Copy module files into a target project in deterministic install order.
 * This is a thin file-staging helper for playground materialization and tests;
 * structured config merging and provider synthesis remain P18 work.
 */
export function stageModuleFiles(options: StageModulesOptions): StagedFile[] {
  const resolved = resolveModules({
    requested: options.requested,
    manifests: options.catalog.manifests,
  });
  const selected = new Set(resolved.selected);
  const respectConditions = options.respectConditions ?? true;
  const staged: StagedFile[] = [];

  for (const moduleId of resolved.installOrder) {
    const manifest = options.catalog.manifests.get(moduleId);
    const moduleDir = options.catalog.moduleDirs.get(moduleId);
    if (manifest === undefined || moduleDir === undefined) {
      throw new Error(`Module "${moduleId}" is missing from the loaded catalog`);
    }
    for (const file of manifest.files) {
      if (respectConditions && !conditionSatisfied(file.condition, selected)) continue;
      const absoluteSource = path.resolve(moduleDir, file.source);
      if (!existsSync(absoluteSource)) {
        throw new Error(`Module "${moduleId}" missing file source: ${file.source}`);
      }
      const absoluteTarget = assertSafeTarget(options.targetRoot, file.target);
      if (existsSync(absoluteTarget)) {
        if (file.overwritePolicy === "error") {
          throw new Error(
            `Module "${moduleId}" refuses to overwrite existing file: ${file.target}`,
          );
        }
        if (file.overwritePolicy === "skip-if-identical") {
          const sourceStat = statSync(absoluteSource);
          const targetStat = statSync(absoluteTarget);
          if (sourceStat.isFile() && targetStat.isFile()) {
            const same = readFileSync(absoluteSource).equals(readFileSync(absoluteTarget));
            if (same) {
              staged.push({
                moduleId,
                source: absoluteSource,
                target: absoluteTarget,
              });
              continue;
            }
          }
          // Content differs: still copy for staging (prompt policy is CLI-only).
        }
      }
      mkdirSync(path.dirname(absoluteTarget), { recursive: true });
      cpSync(absoluteSource, absoluteTarget, { recursive: true });
      staged.push({
        moduleId,
        source: absoluteSource,
        target: absoluteTarget,
      });
    }
  }

  return staged;
}

/**
 * Merge module dependency and script declarations into a package.json object.
 * Keys are sorted for deterministic output. Does not write to disk.
 */
export function mergePackageJsonFromModules(
  packageJson: Record<string, unknown>,
  manifests: readonly ModuleManifest[],
): Record<string, unknown> {
  const dependencies = {
    ...((packageJson.dependencies as Record<string, string> | undefined) ?? {}),
  };
  const devDependencies = {
    ...((packageJson.devDependencies as Record<string, string> | undefined) ?? {}),
  };
  const scripts = {
    ...((packageJson.scripts as Record<string, string> | undefined) ?? {}),
  };

  for (const manifest of manifests) {
    Object.assign(dependencies, manifest.dependencies);
    Object.assign(devDependencies, manifest.devDependencies);
    for (const op of manifest.configOperations) {
      if (op.type === "package-json-scripts") {
        Object.assign(scripts, op.scripts);
      }
    }
  }

  const sortRecord = (record: Record<string, string>): Record<string, string> =>
    Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

  return {
    ...packageJson,
    scripts: sortRecord(scripts),
    dependencies: sortRecord(dependencies),
    devDependencies: sortRecord(devDependencies),
  };
}

/** Write a JSON file with a trailing newline and stable 2-space indentation. */
export function writeJson(filePath: string, value: unknown): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}
