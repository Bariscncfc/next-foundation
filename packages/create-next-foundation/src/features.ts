import {
  isNonSelectableModule,
  type ModuleManifest,
  PROFILE_IDS,
  type ProfileId,
} from "@next-foundation/generator-core";

import { CliError, EXIT } from "./exit-codes.js";

export function parseFeaturesList(raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === "") return [];
  const ids = raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return [...new Set(ids)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function assertProfileId(value: string): ProfileId {
  if (!(PROFILE_IDS as readonly string[]).includes(value)) {
    throw new CliError(
      `Unknown profile "${value}". Choose one of: ${PROFILE_IDS.join(", ")}.`,
      EXIT.VALIDATION,
    );
  }
  return value as ProfileId;
}

export function assertSelectableFeatures(
  features: readonly string[],
  manifests: ReadonlyMap<string, ModuleManifest>,
): void {
  for (const id of features) {
    if (isNonSelectableModule(id)) {
      throw new CliError(
        `Module "${id}" is unfinished and cannot be selected (Storybook/OpenAPI stubs are not available yet).`,
        EXIT.VALIDATION,
      );
    }
    if (!manifests.has(id)) {
      throw new CliError(
        `Unknown module "${id}". Run with --help and check available modules in the catalog.`,
        EXIT.VALIDATION,
      );
    }
  }
}

/** Modules the user may add on top of a profile (excludes profile defaults and stubs). */
export function selectableAddonModuleIds(
  manifests: ReadonlyMap<string, ModuleManifest>,
  profileModules: readonly string[],
): string[] {
  const excluded = new Set(profileModules);
  return [...manifests.keys()]
    .filter((id) => !isNonSelectableModule(id) && !excluded.has(id))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
