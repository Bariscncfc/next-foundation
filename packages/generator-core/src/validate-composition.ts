import { DEPENDENCY_CATALOG, isCatalogPackage } from "./dependency-catalog.js";
import type { ModuleManifest } from "./manifest.js";

export type CompositionIssue = {
  code:
    | "file-collision"
    | "incompatible-dependency"
    | "missing-required-file"
    | "invalid-configuration"
    | "path-traversal"
    | "unsupported-combination";
  message: string;
};

export type PlannedFile = {
  moduleId: string;
  target: string;
  overwritePolicy: "error" | "prompt" | "skip-if-identical";
  condition?: string;
};

/**
 * Detect colliding targets across modules when an earlier writer used `error`
 * and a later writer would replace it without an explicit prompt/skip policy.
 */
export function detectFileCollisions(planned: readonly PlannedFile[]): CompositionIssue[] {
  const issues: CompositionIssue[] = [];
  const seen = new Map<string, PlannedFile>();

  for (const file of planned) {
    const prior = seen.get(file.target);
    if (prior === undefined) {
      seen.set(file.target, file);
      continue;
    }
    // Same module overwriting its own target via conditional variants is intentional.
    if (prior.moduleId === file.moduleId) {
      seen.set(file.target, file);
      continue;
    }
    if (prior.overwritePolicy === "error" && file.overwritePolicy === "error") {
      issues.push({
        code: "file-collision",
        message: `File collision on "${file.target}" between modules "${prior.moduleId}" and "${file.moduleId}"`,
      });
    }
    seen.set(file.target, file);
  }

  return issues;
}

/** Verify dependency versions agree with the catalog and across modules. */
export function detectDependencyConflicts(
  manifests: readonly ModuleManifest[],
): CompositionIssue[] {
  const issues: CompositionIssue[] = [];
  const versions = new Map<string, { version: string; moduleId: string }>();

  for (const manifest of manifests) {
    for (const [name, version] of Object.entries({
      ...manifest.dependencies,
      ...manifest.devDependencies,
    })) {
      if (!isCatalogPackage(name)) {
        issues.push({
          code: "incompatible-dependency",
          message: `Module "${manifest.id}" references unknown package "${name}"`,
        });
        continue;
      }
      const catalog = DEPENDENCY_CATALOG[name];
      if (version !== catalog) {
        issues.push({
          code: "incompatible-dependency",
          message: `Module "${manifest.id}" requests "${name}@${version}" but catalog pins "${catalog}"`,
        });
      }
      const prior = versions.get(name);
      if (prior !== undefined && prior.version !== version) {
        issues.push({
          code: "incompatible-dependency",
          message: `Incompatible versions for "${name}": ${prior.moduleId}@${prior.version} vs ${manifest.id}@${version}`,
        });
      }
      versions.set(name, { version, moduleId: manifest.id });
    }
  }

  return issues;
}

/** Flag known unsupported optional combinations that would leave missing imports. */
export function detectUnsupportedCombinations(selected: ReadonlySet<string>): CompositionIssue[] {
  const issues: CompositionIssue[] = [];
  if (selected.has("testing") && selected.has("auth") && !selected.has("query")) {
    issues.push({
      code: "unsupported-combination",
      message:
        'Selecting "testing" with "auth" requires "query" (auth-aware render helpers need QueryClient)',
    });
  }
  return issues;
}

export function collectCompositionIssues(input: {
  manifests: readonly ModuleManifest[];
  selected: ReadonlySet<string>;
  plannedFiles: readonly PlannedFile[];
}): CompositionIssue[] {
  return [
    ...detectFileCollisions(input.plannedFiles),
    ...detectDependencyConflicts(input.manifests),
    ...detectUnsupportedCombinations(input.selected),
  ];
}
