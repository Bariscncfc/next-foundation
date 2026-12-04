import type { ModuleManifest } from "./manifest.js";

export class ModuleResolutionError extends Error {
  readonly code: "unknown-module" | "cycle" | "conflict" | "missing-required";

  constructor(code: ModuleResolutionError["code"], message: string) {
    super(message);
    this.name = "ModuleResolutionError";
    this.code = code;
  }
}

export type ResolveModulesInput = {
  /** Requested module ids (order is ignored; result is deterministic). */
  requested: readonly string[];
  /** Catalog of available manifests keyed by id. */
  manifests: ReadonlyMap<string, ModuleManifest> | Readonly<Record<string, ModuleManifest>>;
  /** Modules already installed in the target project (not re-installed). */
  alreadyInstalled?: readonly string[];
};

export type ResolveModulesResult = {
  /** Deterministic topological install order (requested + transitive requires, minus already installed). */
  installOrder: string[];
  /** Full selected set including already-installed modules. */
  selected: string[];
  /** Manifests for modules that still need installation, in installOrder. */
  toInstall: ModuleManifest[];
};

function isManifestRecord(
  manifests: ResolveModulesInput["manifests"],
): manifests is Readonly<Record<string, ModuleManifest>> {
  // ReadonlyMap is a Map at runtime; TS does not narrow the interface via `instanceof Map`.
  return !(manifests instanceof Map);
}

function asMap(manifests: ResolveModulesInput["manifests"]): Map<string, ModuleManifest> {
  if (!isManifestRecord(manifests)) {
    const result = new Map<string, ModuleManifest>();
    // `instanceof Map` erases ReadonlyMap generics; copy through forEach with explicit types.
    manifests.forEach((manifest: ModuleManifest, id: string) => {
      result.set(id, manifest);
    });
    return result;
  }

  const result = new Map<string, ModuleManifest>();
  for (const id of Object.keys(manifests)) {
    if (!Object.hasOwn(manifests, id)) continue;
    const manifest = manifests[id];
    if (manifest !== undefined) {
      result.set(id, manifest);
    }
  }
  return result;
}

function requireManifest(catalog: ReadonlyMap<string, ModuleManifest>, id: string): ModuleManifest {
  const manifest = catalog.get(id);
  if (manifest === undefined) {
    throw new ModuleResolutionError("unknown-module", `Unknown module "${id}"`);
  }
  return manifest;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Expand `requires` transitively, detect cycles, validate conflicts, and return a
 * deterministic topological installation order (lexicographic Kahn tie-break).
 */
export function resolveModules(input: ResolveModulesInput): ResolveModulesResult {
  const catalog = asMap(input.manifests);
  const already = new Set(input.alreadyInstalled ?? []);
  const requested = [...new Set(input.requested)].sort(compareIds);

  for (const id of requested) {
    if (!catalog.has(id)) {
      throw new ModuleResolutionError("unknown-module", `Unknown module "${id}"`);
    }
  }
  for (const id of already) {
    if (!catalog.has(id)) {
      throw new ModuleResolutionError("unknown-module", `Unknown already-installed module "${id}"`);
    }
  }

  // Transitive closure of requested modules.
  const selected = new Set<string>();
  const visiting = new Set<string>();
  const visitStack: string[] = [];

  const visit = (id: string): void => {
    if (selected.has(id)) return;
    if (visiting.has(id)) {
      const cycleStart = visitStack.indexOf(id);
      const cycle = [...visitStack.slice(cycleStart), id].join(" -> ");
      throw new ModuleResolutionError("cycle", `Dependency cycle detected: ${cycle}`);
    }
    const manifest = requireManifest(catalog, id);
    visiting.add(id);
    visitStack.push(id);
    const requires = [...manifest.requires].sort(compareIds);
    for (const dep of requires) {
      if (!catalog.has(dep)) {
        throw new ModuleResolutionError(
          "missing-required",
          `Module "${id}" requires unknown module "${dep}"`,
        );
      }
      visit(dep);
    }
    visitStack.pop();
    visiting.delete(id);
    selected.add(id);
  };

  for (const id of requested) visit(id);
  for (const id of already) visit(id);

  // Conflict validation across the full selected set.
  const selectedList = [...selected].sort(compareIds);
  for (const id of selectedList) {
    const manifest = catalog.get(id);
    if (manifest === undefined) continue;
    for (const conflict of manifest.conflicts) {
      if (selected.has(conflict)) {
        throw new ModuleResolutionError(
          "conflict",
          `Module "${id}" conflicts with selected module "${conflict}"`,
        );
      }
    }
  }

  // Deterministic Kahn topological sort with lexicographic ready-set tie-break.
  const selectedRequires = new Map<string, Set<string>>();
  const dependents = new Map<string, Set<string>>();
  for (const id of selectedList) {
    dependents.set(id, new Set());
  }
  for (const id of selectedList) {
    const manifest = requireManifest(catalog, id);
    const deps = new Set(manifest.requires.filter((dep) => selected.has(dep)));
    selectedRequires.set(id, deps);
    for (const dep of deps) {
      const dependentsOfDep = dependents.get(dep);
      if (dependentsOfDep === undefined) {
        throw new ModuleResolutionError(
          "unknown-module",
          `Internal resolution error: missing dependents set for "${dep}"`,
        );
      }
      dependentsOfDep.add(id);
    }
  }

  const indegree = new Map<string, number>();
  for (const id of selectedList) {
    const deps = selectedRequires.get(id);
    if (deps === undefined) {
      throw new ModuleResolutionError(
        "unknown-module",
        `Internal resolution error: missing requires set for "${id}"`,
      );
    }
    indegree.set(id, deps.size);
  }

  const ready = selectedList.filter((id) => indegree.get(id) === 0).sort(compareIds);
  const order: string[] = [];

  while (ready.length > 0) {
    const id = ready.shift();
    if (id === undefined) break;
    order.push(id);
    const dependentsOfId = dependents.get(id);
    if (dependentsOfId === undefined) {
      throw new ModuleResolutionError(
        "unknown-module",
        `Internal resolution error: missing dependents set for "${id}"`,
      );
    }
    const next = [...dependentsOfId].sort(compareIds);
    for (const child of next) {
      const nextDegree = (indegree.get(child) ?? 0) - 1;
      indegree.set(child, nextDegree);
      if (nextDegree === 0) {
        // Insert keeping ready sorted.
        let inserted = false;
        for (let i = 0; i < ready.length; i += 1) {
          const current = ready[i];
          if (current !== undefined && compareIds(child, current) < 0) {
            ready.splice(i, 0, child);
            inserted = true;
            break;
          }
        }
        if (!inserted) ready.push(child);
      }
    }
  }

  if (order.length !== selectedList.length) {
    // Should be unreachable when DFS cycle detection works; keep as a hard guard.
    throw new ModuleResolutionError("cycle", "Dependency cycle detected during topological sort");
  }

  const installOrder = order.filter((id) => !already.has(id));
  const toInstall = installOrder.map((id) => requireManifest(catalog, id));

  return {
    installOrder,
    selected: order,
    toInstall,
  };
}
