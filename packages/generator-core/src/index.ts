/**
 * Public entry point of the Next Foundation generation engine.
 *
 * P16 delivers manifest validation, the dependency catalog, deterministic
 * module resolution (DAG / cycles / conflicts), and thin file staging.
 * P17 adds declarative project profiles and profile-plus-override resolution.
 * Full configuration merging and provider synthesis are P18.
 */

export const GENERATOR_CORE_PACKAGE_NAME = "@next-foundation/generator-core";

export {
  type CatalogPackageName,
  catalogVersion,
  DEPENDENCY_CATALOG,
  isCatalogPackage,
} from "./dependency-catalog.js";
export {
  assertCatalogReferences,
  type LoadedModuleCatalog,
  loadModuleCatalog,
} from "./load-catalog.js";
export {
  assertProfileModuleReferences,
  type LoadedProfileCatalog,
  loadProfileCatalog,
  PROFILE_IDS,
} from "./load-profiles.js";
export {
  type ConfigOperation,
  type IntegrationRequirement,
  integrationRequirementSchema,
  type ModuleEnvVar,
  type ModuleFileEntry,
  type ModuleManifest,
  moduleManifestSchema,
  parseModuleManifest,
  safeParseModuleManifest,
} from "./manifest.js";
export {
  isNonSelectableModule,
  NON_SELECTABLE_MODULES,
  type NonSelectableModule,
  parseProfileManifest,
  type ProfileId,
  type ProfileIndexingDefault,
  type ProfileLayoutDefault,
  type ProfileManifest,
  profileManifestSchema,
  safeParseProfileManifest,
} from "./profile.js";
export {
  ModuleResolutionError,
  resolveModules,
  type ResolveModulesInput,
  type ResolveModulesResult,
} from "./resolve.js";
export {
  ProfileResolutionError,
  resolveProfile,
  type ResolveProfileInput,
  type ResolveProfileResult,
} from "./resolve-profile.js";
export {
  mergePackageJsonFromModules,
  type StagedFile,
  stageModuleFiles,
  type StageModulesOptions,
  writeJson,
} from "./stage-files.js";
