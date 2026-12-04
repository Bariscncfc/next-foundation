import type { ModuleManifest } from "./manifest.js";
import { isNonSelectableModule, type ProfileId, type ProfileManifest } from "./profile.js";
import { ModuleResolutionError, resolveModules, type ResolveModulesResult } from "./resolve.js";

export class ProfileResolutionError extends Error {
  readonly code:
    | "unknown-profile"
    | "unknown-module"
    | "non-selectable-module"
    | "excluded-required"
    | "conflict"
    | "cycle"
    | "missing-required";

  constructor(code: ProfileResolutionError["code"], message: string) {
    super(message);
    this.name = "ProfileResolutionError";
    this.code = code;
  }
}

export type ResolveProfileInput = {
  /** Profile id or an already-parsed profile manifest. */
  profile: ProfileId | ProfileManifest;
  /** Catalog of available module manifests keyed by id. */
  manifests: ReadonlyMap<string, ModuleManifest> | Readonly<Record<string, ModuleManifest>>;
  /** Explicit module inclusions (e.g. CLI `--features`). */
  include?: readonly string[];
  /** Explicit module exclusions after profile defaults + includes. */
  exclude?: readonly string[];
  /** Modules already installed in the target project (forwarded to `resolveModules`). */
  alreadyInstalled?: readonly string[];
};

export type ResolveProfileResult = ResolveModulesResult & {
  profileId: ProfileId;
  /** Modules contributed by the profile before overrides. */
  profileModules: string[];
  /** Effective requested set after includes/excludes (before transitive closure). */
  requested: string[];
  /** Include overrides that were applied. */
  included: string[];
  /** Exclude overrides that were applied. */
  excluded: string[];
};

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function uniqueSorted(ids: readonly string[]): string[] {
  return [...new Set(ids)].sort(compareIds);
}

function isManifestRecord(
  manifests: ResolveProfileInput["manifests"],
): manifests is Readonly<Record<string, ModuleManifest>> {
  return !(manifests instanceof Map);
}

function asManifestMap(manifests: ResolveProfileInput["manifests"]): Map<string, ModuleManifest> {
  if (!isManifestRecord(manifests)) {
    const result = new Map<string, ModuleManifest>();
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

function isProfileRecord(
  profiles: ReadonlyMap<ProfileId, ProfileManifest> | Readonly<Record<string, ProfileManifest>>,
): profiles is Readonly<Record<string, ProfileManifest>> {
  return !(profiles instanceof Map);
}

function asProfileMap(
  profiles: ReadonlyMap<ProfileId, ProfileManifest> | Readonly<Record<string, ProfileManifest>>,
): Map<ProfileId, ProfileManifest> {
  if (!isProfileRecord(profiles)) {
    const result = new Map<ProfileId, ProfileManifest>();
    profiles.forEach((manifest: ProfileManifest, id: ProfileId) => {
      result.set(id, manifest);
    });
    return result;
  }
  const result = new Map<ProfileId, ProfileManifest>();
  for (const id of Object.keys(profiles)) {
    if (!Object.hasOwn(profiles, id)) continue;
    const manifest = profiles[id];
    if (manifest !== undefined) {
      result.set(id as ProfileId, manifest);
    }
  }
  return result;
}

function resolveProfileManifest(
  profile: ProfileId | ProfileManifest,
  profiles?: ReadonlyMap<ProfileId, ProfileManifest> | Readonly<Record<string, ProfileManifest>>,
): ProfileManifest {
  if (typeof profile !== "string") {
    return profile;
  }
  if (profiles === undefined) {
    throw new ProfileResolutionError(
      "unknown-profile",
      `Profile "${profile}" was requested without a profile catalog or manifest object`,
    );
  }
  const manifest = asProfileMap(profiles).get(profile);
  if (manifest === undefined) {
    throw new ProfileResolutionError("unknown-profile", `Unknown profile "${profile}"`);
  }
  return manifest;
}

function assertKnownSelectable(
  id: string,
  catalog: ReadonlyMap<string, ModuleManifest>,
  role: "profile" | "include" | "exclude",
): void {
  if (isNonSelectableModule(id)) {
    const where =
      role === "profile"
        ? "selected in a profile"
        : role === "include"
          ? "included via overrides"
          : "excluded via overrides";
    throw new ProfileResolutionError(
      "non-selectable-module",
      `Module "${id}" is unfinished and cannot be ${where}`,
    );
  }
  if (!catalog.has(id)) {
    throw new ProfileResolutionError("unknown-module", `Unknown module "${id}" in ${role}`);
  }
}

/**
 * Expand a profile into a deterministic module install plan.
 *
 * Algorithm:
 * 1. Start from the profile's default `modules`.
 * 2. Union explicit `include` overrides.
 * 3. Subtract explicit `exclude` overrides.
 * 4. Delegate transitive `requires`, cycles, and conflicts to `resolveModules`.
 * 5. Fail if any excluded module was pulled back in as a required dependency.
 */
export function resolveProfile(
  input: ResolveProfileInput & {
    /** Optional profile catalog when `profile` is an id string. */
    profiles?: ReadonlyMap<ProfileId, ProfileManifest> | Readonly<Record<string, ProfileManifest>>;
  },
): ResolveProfileResult {
  const moduleCatalog = asManifestMap(input.manifests);
  const profile = resolveProfileManifest(input.profile, input.profiles);
  const included = uniqueSorted(input.include ?? []);
  const excluded = uniqueSorted(input.exclude ?? []);

  for (const id of profile.modules) {
    assertKnownSelectable(id, moduleCatalog, "profile");
  }
  for (const id of included) {
    assertKnownSelectable(id, moduleCatalog, "include");
  }
  for (const id of excluded) {
    assertKnownSelectable(id, moduleCatalog, "exclude");
  }

  const excludeSet = new Set(excluded);
  const requested = uniqueSorted(
    [...profile.modules, ...included].filter((id) => !excludeSet.has(id)),
  );

  let resolved: ResolveModulesResult;
  try {
    resolved = resolveModules({
      requested,
      manifests: moduleCatalog,
      alreadyInstalled: input.alreadyInstalled,
    });
  } catch (error) {
    if (error instanceof ModuleResolutionError) {
      throw new ProfileResolutionError(error.code, error.message);
    }
    throw error;
  }

  const pulledExcluded = resolved.selected.filter((id) => excludeSet.has(id));
  if (pulledExcluded.length > 0) {
    throw new ProfileResolutionError(
      "excluded-required",
      `Cannot exclude required module${pulledExcluded.length === 1 ? "" : "s"} ${pulledExcluded
        .map((id) => `"${id}"`)
        .join(", ")}: required by the selected module set`,
    );
  }

  return {
    ...resolved,
    profileId: profile.id,
    profileModules: uniqueSorted(profile.modules),
    requested,
    included,
    excluded,
  };
}
